// TinyBVH behind a C interface for the BVH playground, compiled to
// tinybvh.wasm by tools/tinybvh/build-wasm.mjs. Rebuild after every change:
// a spec compares this file's hash with native/manifest.json.
//
// Besides the builders it holds the CPU ray tracer. Its walks, one per layout,
// visit the nodes in the same order as those in src/lib/webgpu/walks.ts, so
// both count the same steps; change them together.

#define TINYBVH_IMPLEMENTATION
#include "tiny_bvh.h"

#include <cstdint>
#include <cstdlib>
#include <cstring>

using namespace tinybvh;

#define API extern "C" __attribute__((used, visibility("default")))

namespace {

// Mirrored by BUILDER_CODES in src/lib/wasm/tinybvh.ts.
enum Builder : uint32_t {
  MIDPOINT,
  BINNED_SAH,
  FULL_SWEEP_SAH,
  HPLOC,
  BONSAI,
  BONSAI_OPTIMIZED,
  SBVH
};

// BVH_GPU marks a child as a leaf in the top bit and keeps its triangle count
// in the 7 bits below, its first triangle in the other 24. TinyBVH cuts a
// larger count silently, so no leaf may hold more.
constexpr uint32_t LEAF_BIT = 0x80000000u;
constexpr uint32_t LEAF_COUNT_SHIFT = 24;
constexpr uint32_t LEAF_COUNT_MASK = 127;
constexpr uint32_t LEAF_FIRST_MASK = 0xffffffu;

constexpr uint32_t OPTIMIZE_ITERATIONS = 25;
constexpr uint32_t STACK_SIZE = 128;
constexpr uint32_t NO_HIT = 0xffffffffu;
constexpr uint32_t COUNTER_MAX = 0xffff;
constexpr float FAR = 1e30f;
constexpr float SMALLEST_DIRECTION = 1e-20f;
constexpr float SMALLEST_DETERMINANT = 1e-12f;
// Keeps a shadow ray from hitting the triangle it starts on, in scene units.
constexpr float SHADOW_OFFSET = 2e-3f;

struct Hit {
  float distance;
  uint32_t slot;      // position in the leaves' triangle list, or NO_HIT
  uint32_t counters;  // steps in the low 16 bits, triangle tests in the high
  uint32_t lit;  // whether the sun reaches it, and above that bit the steps to find out
};
static_assert(sizeof(Hit) == 16, "HIT_BYTES");

struct Camera {
  float eye[3], forward[3], right[3], up[3], light[3];
};
static_assert(sizeof(Camera) == 60, "CAMERA_FLOATS");

// The most triangles a leaf of BVH8_CWBVH can hold.
constexpr uint32_t WIDE8_LEAF_MAX = 3;
constexpr uint32_t WIDE4_NODE_BLOCKS = 4;
constexpr uint32_t WIDE8_NODE_BLOCKS = 5;
constexpr uint32_t BLOCKS_PER_TRIANGLE = 3;
constexpr uint32_t BLOCK_BYTES = 16;

// One built tree: the binary one it comes from and the layout the rays walk.
// Two of them can stand side by side over the same triangles.
struct Side {
  BVH* tree = nullptr;
  BVH_GPU* wide2 = nullptr;
  BVH4_GPU* wide4 = nullptr;
  BVH8_CWBVH* wide8 = nullptr;
  uint32_t width = 2;
  // the triangle of each slot, in the order the layout lists them
  uint32_t* slots = nullptr;
  uint32_t slotCount = 0;
  float sahCost = 0;
  uint32_t depth = 0;

  void clear() {
    // the binary layout shares the tree's own list
    if (width != 2) free(slots);
    delete wide2;
    delete wide4;
    delete wide8;
    delete tree;
    *this = Side();
  }
};

Side sides[2];
const bvhvec4* vertices = nullptr;

bvhvec3 vec(const float* v) { return bvhvec3(v[0], v[1], v[2]); }

float inverse(float d) {
  if (fabsf(d) < SMALLEST_DIRECTION) d = d < 0 ? -SMALLEST_DIRECTION : SMALLEST_DIRECTION;
  return 1.0f / d;
}

float enterBox(const bvhvec3& lo, const bvhvec3& hi, const bvhvec3& o, const bvhvec3& inv, float closest) {
  const bvhvec3 a = (lo - o) * inv, b = (hi - o) * inv;
  const bvhvec3 n = tinybvh_min(a, b), f = tinybvh_max(a, b);
  const float enter = tinybvh_max(tinybvh_max(n.x, n.y), tinybvh_max(n.z, 0.0f));
  const float leave = tinybvh_min(tinybvh_min(f.x, f.y), tinybvh_min(f.z, closest));
  return enter <= leave ? enter : FAR;
}

// Möller-Trumbore; the distance, or FAR for a miss.
float hitTriangle(uint32_t triangle, const bvhvec3& o, const bvhvec3& d) {
  const bvhvec3 a = vertices[triangle * 3];
  const bvhvec3 e1 = bvhvec3(vertices[triangle * 3 + 1]) - a;
  const bvhvec3 e2 = bvhvec3(vertices[triangle * 3 + 2]) - a;
  const bvhvec3 h = tinybvh_cross(d, e2);
  const float determinant = tinybvh_dot(e1, h);
  if (fabsf(determinant) < SMALLEST_DETERMINANT) return FAR;
  const float f = 1.0f / determinant;
  const bvhvec3 s = o - a;
  const float u = f * tinybvh_dot(s, h);
  if (u < 0 || u > 1) return FAR;
  const bvhvec3 q = tinybvh_cross(s, e1);
  const float v = f * tinybvh_dot(d, q);
  if (v < 0 || u + v > 1) return FAR;
  const float t = f * tinybvh_dot(e2, q);
  return t > 0 ? t : FAR;
}

// One thing that happens on a walk, mirrored by EVENT in src/lib/ray/ray-walk.ts.
enum EventKind : uint32_t { NODE_READ, BOX_HIT, BOX_MISSED, LEAF_OPENED, TRIANGLE_TESTED };
struct Event {
  uint32_t kind;
  uint32_t id;  // the node or leaf, or the triangle
  float low[3], high[3];  // the box; for a triangle low[0] is its distance
};
static_assert(sizeof(Event) == 32, "EVENT_WORDS");

// The walks report to a recorder. Tracing takes this one, which does nothing
// and costs nothing; following one ray takes `Recorder`.
struct NoRecorder {
  void node(uint32_t) {}
  void box(uint32_t, const bvhvec3&, const bvhvec3&, bool) {}
  void leaf(uint32_t) {}
  void triangle(uint32_t, float) {}
};

// Writes the events to `out`, or only counts them without one.
struct Recorder {
  Event* out = nullptr;
  uint32_t count = 0;

  void add(const Event& event) {
    if (out) out[count] = event;
    count++;
  }
  void node(uint32_t id) { add({NODE_READ, id, {}, {}}); }
  void box(uint32_t id, const bvhvec3& low, const bvhvec3& high, bool hit) {
    add({hit ? BOX_HIT : BOX_MISSED, id, {low.x, low.y, low.z}, {high.x, high.y, high.z}});
  }
  void leaf(uint32_t id) { add({LEAF_OPENED, id, {}, {}}); }
  void triangle(uint32_t id, float distance) { add({TRIANGLE_TESTED, id, {distance}, {}}); }
};

// What a walk has found so far; `test` takes the triangle of a slot.
template <typename Events>
struct Walk {
  const bvhvec3 o, d;
  const uint32_t* slots;
  Events& events;
  float closest = FAR;
  uint32_t slot = NO_HIT, steps = 0, tests = 0;

  void test(uint32_t candidate) {
    tests++;
    const float t = hitTriangle(slots[candidate], o, d);
    events.triangle(slots[candidate], t);
    if (t < closest) closest = t, slot = candidate;
  }
};

template <typename Events>
void walk2(const Side& side, Walk<Events>& walk, const bvhvec3& inv, bool anyHit) {
  uint32_t stack[STACK_SIZE], stackSize = 0, current = 0;
  while (true) {
    if (current & LEAF_BIT) {
      const uint32_t count = (current >> LEAF_COUNT_SHIFT) & LEAF_COUNT_MASK;
      const uint32_t first = current & LEAF_FIRST_MASK;
      walk.events.leaf(current);
      for (uint32_t i = 0; i < count; i++) walk.test(first + i);
      if (anyHit && walk.slot != NO_HIT) return;
    } else {
      walk.steps++;
      walk.events.node(current);
      const auto& node = side.wide2->bvhNode[current];
      uint32_t near = node.left, far = node.right;
      float nearEnter = enterBox(node.lmin, node.lmax, walk.o, inv, walk.closest);
      float farEnter = enterBox(node.rmin, node.rmax, walk.o, inv, walk.closest);
      walk.events.box(node.left, node.lmin, node.lmax, nearEnter < FAR);
      walk.events.box(node.right, node.rmin, node.rmax, farEnter < FAR);
      if (nearEnter > farEnter) tinybvh_swap(nearEnter, farEnter), tinybvh_swap(near, far);
      if (nearEnter < FAR) {
        if (farEnter < FAR && stackSize < STACK_SIZE) stack[stackSize++] = far;
        current = near;
        continue;
      }
    }
    if (stackSize == 0) return;
    current = stack[--stackSize];
  }
}

uint32_t byteOf(uint32_t word, uint32_t index) { return (word >> (index * 8)) & 255u; }

struct Box {
  bvhvec3 low, high;
};

// Where a wide node's children are: their corners are bytes on this grid.
struct Grid {
  bvhvec3 low, extent;
  Box box(const bvhvec3& from, const bvhvec3& to) const { return {low + from * extent, low + to * extent}; }
};

Grid grid4(const bvhvec4* node) { return {bvhvec3(node[0]), bvhvec3(node[1])}; }
// In BVH8_CWBVH the scale of each axis is a power of two.
Grid grid8(const bvhvec4* node) {
  const uint32_t scales = tinybvh_as_uint(node[0].w);
  return {bvhvec3(node[0]), bvhvec3(tinybvh_as_float(byteOf(scales, 0) << 23), tinybvh_as_float(byteOf(scales, 1) << 23),
                                    tinybvh_as_float(byteOf(scales, 2) << 23))};
}

Box childBox4(const uint32_t* node, const Grid& grid, uint32_t i) {
  return grid.box(bvhvec3(float(byteOf(node[3], i)), float(byteOf(node[8], i)), float(byteOf(node[10], i))),
                  bvhvec3(float(byteOf(node[7], i)), float(byteOf(node[9], i)), float(byteOf(node[11], i))));
}
Box childBox8(const uint32_t* node, const Grid& grid, uint32_t i) {
  const uint32_t word = i >> 2, lane = i & 3;
  return grid.box(
      bvhvec3(float(byteOf(node[8 + word], lane)), float(byteOf(node[10 + word], lane)), float(byteOf(node[12 + word], lane))),
      bvhvec3(float(byteOf(node[14 + word], lane)), float(byteOf(node[16 + word], lane)), float(byteOf(node[18 + word], lane))));
}

// BVH4_GPU: a node is 4 blocks; its leaves' triangles follow it, 3 blocks
// each, and hold their slot where TinyBVH wrote the triangle's number.
// Nearest child first; the triangles of a leaf are tested right away.
template <typename Events>
void walk4(const Side& side, Walk<Events>& walk, const bvhvec3& inv, bool anyHit) {
  const bvhvec4* data = side.wide4->bvh4Data;
  const uint32_t* words = (const uint32_t*)data;
  uint32_t stack[STACK_SIZE], stackSize = 0, current = 0;
  while (true) {
    walk.steps++;
    walk.events.node(current);
    const uint32_t* node = words + current * 4;
    const Grid grid = grid4(data + current);
    float enter[4];
    uint32_t info[4], count = 0;
    for (uint32_t i = 0; i < 4; i++) {
      const uint32_t child = node[12 + i];
      if (child == 0) continue;
      const Box box = childBox4(node, grid, i);
      const float distance = enterBox(box.low, box.high, walk.o, inv, walk.closest);
      // a leaf has no address of its own: it goes by its first triangle's
      walk.events.box(child & LEAF_BIT ? LEAF_BIT | (current + (child & 0xffff)) : child, box.low, box.high, distance < FAR);
      if (distance == FAR) continue;
      uint32_t place = count++;
      for (; place > 0 && enter[place - 1] > distance; place--) enter[place] = enter[place - 1], info[place] = info[place - 1];
      enter[place] = distance, info[place] = child;
    }
    uint32_t inner = 0;
    for (uint32_t i = 0; i < count; i++) {
      if (info[i] & LEAF_BIT) {
        const uint32_t triangles = (info[i] >> 16) & 0x7fff, first = current + (info[i] & 0xffff);
        walk.events.leaf(LEAF_BIT | first);
        // a hit in a nearer leaf may have made this one too far
        if (enter[i] > walk.closest) continue;
        for (uint32_t t = 0; t < triangles; t++) walk.test(words[(first + t * BLOCKS_PER_TRIANGLE) * 4 + 3]);
        if (anyHit && walk.slot != NO_HIT) return;
      } else {
        info[inner++] = info[i];
      }
    }
    while (inner > 0 && stackSize < STACK_SIZE) stack[stackSize++] = info[--inner];
    if (stackSize == 0) return;
    current = stack[--stackSize];
  }
}

// BVH8_CWBVH after TinyBVH's kernel traverse_cwbvh.cl (MIT), itself after
// Ylitie et al. 2017: the children are visited in the order of the ray's
// octant. A group is a base address and a mask of children still to visit.
template <typename Events>
void walk8(const Side& side, Walk<Events>& walk, const bvhvec3& inv, bool anyHit) {
  const uint32_t* words = (const uint32_t*)side.wide8->bvh8Data;
  const uint32_t octant = 7 - ((walk.d.x < 0 ? 4 : 0) | (walk.d.y < 0 ? 2 : 0) | (walk.d.z < 0 ? 1 : 0));
  uint32_t stackBase[STACK_SIZE], stackMask[STACK_SIZE], stackSize = 0;
  uint32_t base = 0, mask = LEAF_BIT;
  while (true) {
    // the highest child still to visit
    const uint32_t bit = 31 - __builtin_clz(mask);
    const uint32_t inner = mask & 255u;
    mask &= ~(1u << bit);
    if (mask > 0x00ffffffu && stackSize < STACK_SIZE) stackBase[stackSize] = base, stackMask[stackSize++] = mask;
    const uint32_t place = (bit - 24) ^ octant;
    const uint32_t before = __builtin_popcount(inner & ~(0xffffffffu << place));
    walk.steps++;
    walk.events.node(base + before);
    const uint32_t* node = words + (base + before) * WIDE8_NODE_BLOCKS * 4;
    const Grid grid = grid8(side.wide8->bvh8Data + (base + before) * WIDE8_NODE_BLOCKS);
    uint32_t hits = 0;
    for (uint32_t i = 0; i < 8; i++) {
      const uint32_t meta = byteOf(node[6 + (i >> 2)], i & 3);
      if (meta == 0) continue;
      const Box box = childBox8(node, grid, i);
      const bool entered = enterBox(box.low, box.high, walk.o, inv, walk.closest) < FAR;
      const uint32_t index = meta & 31u;
      // inner children stand in a row from the node's base, by their place
      const bool isInner = index >= 24;
      const uint32_t id = isInner ? node[4] + __builtin_popcount((node[3] >> 24) & ((1u << i) - 1))
                                  : LEAF_BIT | (node[5] / BLOCKS_PER_TRIANGLE + index);
      walk.events.box(id, box.low, box.high, entered);
      if (!entered) continue;
      // its triangles are tested within this step
      if (!isInner) walk.events.leaf(id);
      hits |= (meta >> 5) << (index >= 24 ? index ^ octant : index);
    }
    base = node[4];
    mask = (hits & 0xff000000u) | (node[3] >> 24);
    for (uint32_t triangles = hits & 0x00ffffffu; triangles != 0;) {
      const uint32_t triangle = 31 - __builtin_clz(triangles);
      triangles &= ~(1u << triangle);
      walk.test(node[5] / BLOCKS_PER_TRIANGLE + triangle);
    }
    if (anyHit && walk.slot != NO_HIT) return;
    if (mask <= 0x00ffffffu) {
      if (stackSize == 0) return;
      base = stackBase[--stackSize], mask = stackMask[stackSize];
    }
  }
}

template <typename Events>
Hit follow(const Side& side, const bvhvec3& o, const bvhvec3& d, bool anyHit, Events& events, float far = FAR) {
  Walk<Events> walk{o, d, side.slots, events, far};
  const bvhvec3 inv(inverse(d.x), inverse(d.y), inverse(d.z));
  if (side.width == 2) walk2(side, walk, inv, anyHit);
  else if (side.width == 4) walk4(side, walk, inv, anyHit);
  else walk8(side, walk, inv, anyHit);
  return {walk.closest, walk.slot,
          tinybvh_min(walk.steps, COUNTER_MAX) | (tinybvh_min(walk.tests, COUNTER_MAX) << 16), 0};
}

// Nothing further away than `far` is hit.
Hit traverse(const Side& side, const bvhvec3& o, const bvhvec3& d, bool anyHit, float far = FAR) {
  NoRecorder nothing;
  return follow(side, o, d, anyHit, nothing, far);
}

// Through the middle of a pixel, the same for a picture and for one ray.
bvhvec3 pixelDirection(const Camera& camera, uint32_t width, uint32_t height, uint32_t x, uint32_t y) {
  const float sx = (float(x) + 0.5f) / float(width) * 2.0f - 1.0f;
  const float sy = 1.0f - (float(y) + 0.5f) / float(height) * 2.0f;
  return tinybvh_normalize(vec(camera.forward) + sx * vec(camera.right) + sy * vec(camera.up));
}

// The full light: one random path per pixel and pass. The WGSL in
// src/lib/webgpu/light-shader.ts repeats all of it: change both together.
struct Light {
  bvhvec3 sunDirection; float sun;
  bvhvec3 sunColor; float lamps;
  bvhvec3 zenith; float bounces;
  bvhvec3 horizon; float pass;
  bvhvec3 below; float unused;
};
static_assert(sizeof(Light) == 80, "LIGHT_FLOATS");
enum SurfaceKind { MATT, METAL, GLASS };
struct Surface {
  bvhvec3 color; float kind;
  float rough, coat, unused[2];
};
struct Lamp {
  bvhvec3 center; float radius;
  bvhvec3 color; float unused;
};
static_assert(sizeof(Surface) == 32 && sizeof(Lamp) == 32, "SURFACE_FLOATS");

constexpr uint32_t SUM_FLOATS = 6;
constexpr float SURFACE_OFFSET = 2e-3f;
constexpr float GLASS_INDEX = 1.5f;
constexpr float HEAD_ON = 0.04f;  // what glass and coats mirror looked at straight
constexpr float SUN_BLUR = 0.018f;
constexpr float SUN_DISC = 6, SUN_DISC_EXPONENT = 500;
constexpr float LAMP_STRENGTH = 0.32f;
constexpr float LAMP_SEEN = 0.12f, LAMP_MIRRORED = 0.35f;
constexpr float FEWEST_MIRRORED = 0.25f;
// One sample brighter than that would stay a white dot for many passes.
constexpr float BRIGHTEST_SAMPLE = 6;

uint32_t scramble(uint32_t state) {
  const uint32_t word = ((state >> ((state >> 28) + 4)) ^ state) * 277803737u;
  return (word >> 22) ^ word;
}
uint32_t advance(uint32_t state) { return state * 747796405u + 2891336453u; }

// PCG, the same sequence as on the GPU.
struct Random {
  uint32_t state;
  float next() {
    const uint32_t before = state;
    state = advance(state);
    return float(scramble(before) >> 8) / 16777216.0f;
  }
  // a point in the unit ball
  bvhvec3 ball() {
    const float z = next() * 2 - 1, turn = next() * 6.2831853f, r = powf(next(), 1.0f / 3.0f);
    const float flat = sqrtf(tinybvh_max(0.0f, 1 - z * z));
    return r * bvhvec3(flat * cosf(turn), flat * sinf(turn), z);
  }
};

bvhvec3 unpackNormal(uint32_t bits) {
  const float x = tinybvh_max(-1.0f, float(int16_t(bits & 0xffff)) / 32767.0f);
  const float y = tinybvh_max(-1.0f, float(int16_t(bits >> 16)) / 32767.0f);
  const float z = 1 - fabsf(x) - fabsf(y);
  if (z >= 0) return tinybvh_normalize(bvhvec3(x, y, z));
  return tinybvh_normalize(bvhvec3((1 - fabsf(y)) * (x < 0 ? -1.0f : 1.0f), (1 - fabsf(x)) * (y < 0 ? -1.0f : 1.0f), z));
}
bvhvec3 towards(const bvhvec3& n, const bvhvec3& side) { return tinybvh_dot(n, side) < 0 ? -1.0f * n : n; }
bvhvec3 mirror(const bvhvec3& d, const bvhvec3& n) { return d - 2 * tinybvh_dot(d, n) * n; }
float fresnel(float cosine) { return HEAD_ON + (1 - HEAD_ON) * powf(1 - cosine, 5); }

struct Path {
  bvhvec3 origin, direction;
  bvhvec3 carried = bvhvec3(1), gathered = bvhvec3(0);
  Random random;
  uint32_t steps = 0, rays = 0;
  bool alive = true;
};

struct PathTracer {
  const Side& side;
  const Light& light;
  const Surface* surfaces;
  const Lamp* lamps;
  const uint32_t* attributes;

  Path follow(const Camera& camera, uint32_t width, uint32_t height, uint32_t x, uint32_t y) const {
    Path path;
    const uint32_t pass = scramble(advance(uint32_t(light.pass)));
    path.random.state = scramble(advance(y * width + x + pass));
    const float right = (float(x) + path.random.next()) / float(width) * 2 - 1;
    const float down = (float(y) + path.random.next()) / float(height) * 2 - 1;
    path.origin = vec(camera.eye);
    path.direction = tinybvh_normalize(vec(camera.forward) + right * vec(camera.right) - down * vec(camera.up));
    for (uint32_t bounce = 0; path.alive && bounce <= uint32_t(light.bounces); bounce++) advancePath(path, bounce);
    return path;
  }

  Hit shoot(Path& path, const bvhvec3& o, const bvhvec3& d, bool anyHit, float far = FAR) const {
    const Hit hit = traverse(side, o, d, anyHit, far);
    path.steps += hit.counters & COUNTER_MAX, path.rays++;
    return hit;
  }

  bvhvec3 sky(const bvhvec3& d) const {
    const bvhvec3 base = d.y < 0 ? light.below : light.horizon + sqrtf(d.y) * (light.zenith - light.horizon);
    return base + SUN_DISC * powf(tinybvh_max(0.0f, tinybvh_dot(d, light.sunDirection)), SUN_DISC_EXPONENT) * light.sunColor;
  }

  // One ray ahead, and from a matt surface two to the lights.
  void advancePath(Path& path, uint32_t bounce) const {
    const bvhvec3 o = path.origin, d = path.direction;
    const Hit hit = shoot(path, o, d, false);
    path.alive = false;
    float nearest = hit.slot == NO_HIT ? FAR : hit.distance;
    int seen = -1;
    for (int i = 0; i < int(light.lamps); i++) {
      const bvhvec3 to = lamps[i].center - o;
      const float along = tinybvh_dot(to, d), beside = tinybvh_dot(to, to) - along * along, r2 = lamps[i].radius * lamps[i].radius;
      if (along <= 0 || beside >= r2) continue;
      const float distance = along - sqrtf(r2 - beside);
      if (distance > 0 && distance < nearest) nearest = distance, seen = i;
    }
    if (seen >= 0) {
      path.gathered += (bounce ? LAMP_MIRRORED : LAMP_SEEN) * path.carried * lamps[seen].color;
      return;
    }
    if (hit.slot == NO_HIT) {
      path.gathered += path.carried * sky(d);
      return;
    }
    const uint32_t triangle = side.slots[hit.slot];
    const uint32_t* attribute = attributes + triangle * 4;
    const Surface& surface = surfaces[attribute[3]];
    const bvhvec3 point = o + nearest * d, a = vertices[triangle * 3];
    const bvhvec3 e1 = bvhvec3(vertices[triangle * 3 + 1]) - a, e2 = bvhvec3(vertices[triangle * 3 + 2]) - a;
    const bvhvec3 across = tinybvh_cross(e1, e2);
    const float area = tinybvh_dot(across, across);
    const float u = tinybvh_dot(tinybvh_cross(point - a, e2), across) / area;
    const float v = tinybvh_dot(tinybvh_cross(e1, point - a), across) / area;
    const bvhvec3 first = unpackNormal(attribute[0]);
    const bool inside = tinybvh_dot(first, d) > 0;
    const bvhvec3 face = tinybvh_normalize(tinybvh_dot(across, d) > 0 ? -1.0f * across : across);
    bvhvec3 n = tinybvh_normalize((1 - u - v) * towards(first, face) + u * towards(unpackNormal(attribute[1]), face) +
                                  v * towards(unpackNormal(attribute[2]), face));
    if (tinybvh_dot(n, d) > 0) n = face;
    const float cosine = tinybvh_min(1.0f, -tinybvh_dot(d, n));
    const bvhvec3 before = point + SURFACE_OFFSET * face;
    if (surface.kind == GLASS) {
      const float eta = inside ? GLASS_INDEX : 1 / GLASS_INDEX;
      const float k = 1 - eta * eta * (1 - cosine * cosine);
      const float mirrored = fresnel(inside ? sqrtf(tinybvh_max(k, 0.0f)) : cosine);
      path.alive = true;
      if (k < 0 || path.random.next() < mirrored) {
        path.origin = before, path.direction = mirror(d, n);
        return;
      }
      path.origin = point - SURFACE_OFFSET * face;
      path.direction = tinybvh_normalize(eta * d + (eta * cosine - sqrtf(k)) * n);
      if (!inside) path.carried = path.carried * surface.color;
      return;
    }
    const bool metal = surface.kind == METAL;
    if (!metal) path.gathered += path.carried * surface.color * lightAt(path, before, n);
    const float strength = metal ? 1 : surface.coat * fresnel(cosine);
    if (strength <= 0) return;
    const float chance = metal ? 1 : tinybvh_max(FEWEST_MIRRORED, strength);
    if (path.random.next() >= chance) return;
    path.carried = path.carried * (metal ? surface.color : bvhvec3(strength / chance));
    bvhvec3 away = mirror(d, n) + surface.rough * path.random.ball();
    const float under = tinybvh_dot(away, face);
    if (under < 0) away = away - 2 * under * face;
    path.origin = before, path.direction = tinybvh_normalize(away), path.alive = true;
  }

  // What reaches a matt surface straight from sky, sun and one lamp.
  bvhvec3 lightAt(Path& path, const bvhvec3& point, const bvhvec3& n) const {
    bvhvec3 sum = (0.5f + 0.25f * n.y) * (light.horizon + light.zenith) * 0.5f;
    if (light.sun > 0) {
      const bvhvec3 to = tinybvh_normalize(light.sunDirection + SUN_BLUR * path.random.ball());
      const float facing = tinybvh_dot(n, to);
      if (facing > 0 && shoot(path, point, to, true).slot == NO_HIT) sum += facing * light.sunColor;
    }
    if (light.lamps > 0) {
      const Lamp& lamp = lamps[tinybvh_min(int(path.random.next() * light.lamps), int(light.lamps) - 1)];
      const bvhvec3 way = lamp.center + lamp.radius * path.random.ball() - point;
      const float distance = tinybvh_length(way), facing = tinybvh_dot(n, way) / distance;
      if (facing > 0 && shoot(path, point, (1 / distance) * way, true, distance).slot == NO_HIT) {
        sum += (facing / (distance * distance) * LAMP_STRENGTH * light.lamps) * lamp.color;
      }
    }
    return sum;
  }
};

void configure(BVHBuildSettings& settings, uint32_t builder) {
  settings.binnedBVH = builder == BINNED_SAH || builder == SBVH;
  settings.useSpatialSplits = builder == SBVH;
  settings.useFullSweep = builder == FULL_SWEEP_SAH;
  settings.useHPLOC = builder == HPLOC;
}

// Calls `leaf(first slot, count, label)` for every leaf, where the label names
// the box at `level` the leaf lies in, or the leaf's own box further up.
// Returns the levels below the root.
template <typename Leaf>
uint32_t visit2(const Side& side, uint32_t index, uint32_t depth, uint32_t level, uint32_t label, const Leaf& leaf) {
  const auto& node = side.tree->bvhNode[index];
  if (depth <= level) label = index;
  if (node.isLeaf()) {
    leaf(node.leftFirst, node.triCount, label);
    return depth;
  }
  return tinybvh_max(visit2(side, node.leftFirst, depth + 1, level, label, leaf),
                     visit2(side, node.leftFirst + 1, depth + 1, level, label, leaf));
}

// For the wide layouts a leaf is a place in its parent: labels count places.
template <typename Leaf>
uint32_t visit4(const Side& side, uint32_t block, uint32_t depth, uint32_t level, uint32_t label, const Leaf& leaf) {
  const uint32_t* words = (const uint32_t*)side.wide4->bvh4Data;
  uint32_t deepest = depth;
  for (uint32_t i = 0; i < 4; i++) {
    const uint32_t child = words[block * 4 + 12 + i];
    if (child == 0) continue;
    const uint32_t own = depth + 1 <= level ? block * 4 + i + 1 : label;
    if (child & LEAF_BIT) {
      const uint32_t first = block + (child & 0xffff);
      // the slots of a leaf are numbered in a row, see numberTriangles4
      leaf(words[first * 4 + 3], (child >> 16) & 0x7fff, own);
      deepest = tinybvh_max(deepest, depth + 1);
    } else {
      deepest = tinybvh_max(deepest, visit4(side, child, depth + 1, level, own, leaf));
    }
  }
  return deepest;
}

template <typename Leaf>
uint32_t visit8(const Side& side, uint32_t index, uint32_t depth, uint32_t level, uint32_t label, const Leaf& leaf) {
  const uint32_t* node = (const uint32_t*)side.wide8->bvh8Data + index * WIDE8_NODE_BLOCKS * 4;
  const uint32_t inner = node[3] >> 24;
  uint32_t deepest = depth;
  for (uint32_t i = 0; i < 8; i++) {
    const uint32_t meta = byteOf(node[6 + (i >> 2)], i & 3);
    if (meta == 0) continue;
    const uint32_t own = depth + 1 <= level ? index * 8 + i + 1 : label;
    if (inner & (1u << i)) {
      const uint32_t child = node[4] + __builtin_popcount(inner & ((1u << i) - 1));
      deepest = tinybvh_max(deepest, visit8(side, child, depth + 1, level, own, leaf));
    } else {
      leaf(node[5] / BLOCKS_PER_TRIANGLE + (meta & 31u), __builtin_popcount(meta >> 5), own);
      deepest = tinybvh_max(deepest, depth + 1);
    }
  }
  return deepest;
}

template <typename Leaf>
uint32_t visitLeaves(const Side& side, uint32_t level, const Leaf& leaf) {
  if (side.width == 2) return visit2(side, 0, 0, level, 0, leaf);
  return side.width == 4 ? visit4(side, 0, 0, level, 0, leaf) : visit8(side, 0, 0, level, 0, leaf);
}

// Calls `emit(label, box)` for every box `level` levels below this node, and
// for the leaves further up, with the labels of the visits above.
template <typename Emit>
void boxes2(const Side& side, uint32_t index, uint32_t level, const Emit& emit) {
  const auto& node = side.tree->bvhNode[index];
  if (level == 0 || node.isLeaf()) return emit(index, Box{node.aabbMin, node.aabbMax});
  boxes2(side, node.leftFirst, level - 1, emit);
  boxes2(side, node.leftFirst + 1, level - 1, emit);
}

template <typename Emit>
void boxes4(const Side& side, uint32_t block, uint32_t level, const Emit& emit) {
  const uint32_t* node = (const uint32_t*)side.wide4->bvh4Data + block * 4;
  const Grid grid = grid4(side.wide4->bvh4Data + block);
  for (uint32_t i = 0; i < 4; i++) {
    const uint32_t child = node[12 + i];
    if (child == 0) continue;
    if (level == 1 || child & LEAF_BIT) emit(block * 4 + i + 1, childBox4(node, grid, i));
    else boxes4(side, child, level - 1, emit);
  }
}

template <typename Emit>
void boxes8(const Side& side, uint32_t index, uint32_t level, const Emit& emit) {
  const uint32_t* node = (const uint32_t*)side.wide8->bvh8Data + index * WIDE8_NODE_BLOCKS * 4;
  const Grid grid = grid8(side.wide8->bvh8Data + index * WIDE8_NODE_BLOCKS);
  const uint32_t inner = node[3] >> 24;
  for (uint32_t i = 0; i < 8; i++) {
    if (byteOf(node[6 + (i >> 2)], i & 3) == 0) continue;
    if (level == 1 || !(inner & (1u << i))) emit(index * 8 + i + 1, childBox8(node, grid, i));
    else boxes8(side, node[4] + __builtin_popcount(inner & ((1u << i) - 1)), level - 1, emit);
  }
}

// BVH4_GPU keeps its triangles between the nodes. Numbers them in the order
// they lie there and lists the triangle of each number.
void numberTriangles4(Side& side, uint32_t block) {
  uint32_t* words = (uint32_t*)side.wide4->bvh4Data;
  for (uint32_t i = 0; i < 4; i++) {
    const uint32_t child = words[block * 4 + 12 + i];
    if (child == 0) continue;
    if (!(child & LEAF_BIT)) {
      numberTriangles4(side, child);
      continue;
    }
    for (uint32_t t = 0; t < ((child >> 16) & 0x7fff); t++) {
      uint32_t& number = words[(block + (child & 0xffff) + t * BLOCKS_PER_TRIANGLE) * 4 + 3];
      side.slots[side.slotCount] = number;
      number = side.slotCount++;
    }
  }
}

void layOut(Side& side) {
  BVH& tree = *side.tree;
  if (side.width == 2) {
    side.wide2 = new BVH_GPU();
    side.wide2->ConvertFrom(tree);
    side.slots = tree.primIdx, side.slotCount = tree.idxCount;
    side.sahCost = tree.SAHCost();
    return;
  }
  side.slots = (uint32_t*)malloc(tree.idxCount * sizeof(uint32_t));
  if (side.width == 4) {
    MBVH<4> wide(tree);
    side.sahCost = wide.SAHCost();
    side.wide4 = new BVH4_GPU();
    side.wide4->ConvertFrom(wide);
    numberTriangles4(side, 0);
    return;
  }
  MBVH<8> wide;
  wide.leafPrimLimit = WIDE8_LEAF_MAX;
  wide.ConvertFrom(tree);
  side.sahCost = wide.SAHCost();
  side.wide8 = new BVH8_CWBVH();
  side.wide8->ConvertFrom(wide);
  side.slotCount = tree.idxCount;
  for (uint32_t i = 0; i < side.slotCount; i++)
    side.slots[i] = tinybvh_as_uint(side.wide8->bvh8Tris[i * BLOCKS_PER_TRIANGLE + 2].w);
}

}  // namespace

API void* lab_alloc(uint32_t bytes) { return aligned_alloc(64, (size_t(bytes) + 63) & ~size_t(63)); }
API void lab_free(void* memory) { free(memory); }

// Frees both trees; the next builds take `triangles`, 3 vertices of 4 floats
// each, which stay the caller's and must outlive the trees.
API void lab_load(const bvhvec4* triangles) {
  for (Side& side : sides) side.clear();
  vertices = triangles;
}

API void lab_build(uint32_t index, uint32_t count, uint32_t builder, uint32_t width, uint32_t maxLeafTriangles) {
  Side& side = sides[index];
  side.clear();
  side.width = width;
  side.tree = new BVH();
  configure(side.tree->settings, builder);
  if (builder == MIDPOINT) side.tree->BuildQuick(vertices, count);
  else side.tree->Build(vertices, count);
  if (builder == BONSAI_OPTIMIZED) side.tree->Optimize(OPTIMIZE_ITERATIONS);
  const uint32_t most = width == 8 ? WIDE8_LEAF_MAX : LEAF_COUNT_MASK;
  side.tree->SplitLeafs(tinybvh_max(1u, tinybvh_min(maxLeafTriangles, most)));
  side.tree->Compact();
  layOut(side);
  side.depth = visitLeaves(side, 0, [](uint32_t, uint32_t, uint32_t) {});
}

// Frees one tree.
API void lab_clear(uint32_t index) { sides[index].clear(); }

API const void* lab_nodes(uint32_t index) {
  const Side& side = sides[index];
  if (side.width == 2) return side.wide2->bvhNode;
  return side.width == 4 ? (const void*)side.wide4->bvh4Data : side.wide8->bvh8Data;
}
API uint32_t lab_node_bytes(uint32_t index) {
  const Side& side = sides[index];
  if (side.width == 2) return side.wide2->usedNodes * sizeof(BVH_GPU::BVHNode);
  return (side.width == 4 ? side.wide4->usedBlocks : side.wide8->usedBlocks) * BLOCK_BYTES;
}
API uint32_t lab_node_count(uint32_t index) {
  const Side& side = sides[index];
  if (side.width == 2) return side.wide2->usedNodes;
  if (side.width == 8) return side.wide8->usedBlocks / WIDE8_NODE_BLOCKS;
  return (side.wide4->usedBlocks - side.slotCount * BLOCKS_PER_TRIANGLE) / WIDE4_NODE_BLOCKS;
}
API const void* lab_slots(uint32_t index) { return sides[index].slots; }
API uint32_t lab_slot_count(uint32_t index) { return sides[index].slotCount; }
API float lab_sah_cost(uint32_t index) { return sides[index].sahCost; }
API uint32_t lab_depth(uint32_t index) { return sides[index].depth; }

// For every slot the box at `level` of the tree that holds it.
API void lab_labels(uint32_t index, uint32_t level, uint32_t* out) {
  visitLeaves(sides[index], level, [out](uint32_t first, uint32_t count, uint32_t label) {
    for (uint32_t i = 0; i < count; i++) out[first + i] = label;
  });
}

// A box of a level, mirrored by BOX_WORDS in src/lib/boxes/level-boxes.ts.
struct LevelBox {
  uint32_t label;  // as lab_labels names it
  float low[3], high[3];
};
static_assert(sizeof(LevelBox) == 28, "BOX_WORDS");

// Writes the boxes at `level` to `out` and returns how many there are;
// without `out` it only counts them.
API uint32_t lab_boxes(uint32_t index, uint32_t level, LevelBox* out) {
  const Side& side = sides[index];
  uint32_t count = 0;
  const auto emit = [&](uint32_t label, const Box& box) {
    if (out) out[count] = {label, {box.low.x, box.low.y, box.low.z}, {box.high.x, box.high.y, box.high.z}};
    count++;
  };
  // the root is in no node of the wide layouts: its box is the binary tree's
  if (side.width == 2 || level == 0) boxes2(side, 0, level, emit);
  else if (side.width == 4) boxes4(side, 0, level, emit);
  else boxes8(side, 0, level, emit);
  return count;
}

// Traces the rows [firstRow, endRow) of a width × height image into `out`,
// which starts at firstRow.
API void lab_trace(uint32_t index, const Camera* camera, uint32_t width, uint32_t height, uint32_t firstRow, uint32_t endRow, Hit* out) {
  const bvhvec3 eye = vec(camera->eye), light = vec(camera->light);
  for (uint32_t y = firstRow; y < endRow; y++)
    for (uint32_t x = 0; x < width; x++) {
      const bvhvec3 d = pixelDirection(*camera, width, height, x, y);
      Hit hit = traverse(sides[index], eye, d, false);
      if (hit.slot != NO_HIT) {
        const bvhvec3 start = eye + hit.distance * d + SHADOW_OFFSET * (light - d);
        const Hit shadow = traverse(sides[index], start, light, true);
        hit.lit = (shadow.counters & COUNTER_MAX) << 1 | (shadow.slot == NO_HIT ? 1 : 0);
      }
      *out++ = hit;
    }
}

// Adds one pass of the full light to `sum`, SUM_FLOATS per pixel, which starts
// at firstRow. `attributes` holds 4 words per triangle: three packed normals
// and the material.
API void lab_light(uint32_t index, const Camera* camera, const Light* light, const Surface* surfaces, const Lamp* lamps,
                   const uint32_t* attributes, uint32_t width, uint32_t height, uint32_t firstRow, uint32_t endRow, float* sum) {
  const PathTracer tracer{sides[index], *light, surfaces, lamps, attributes};
  for (uint32_t y = firstRow; y < endRow; y++)
    for (uint32_t x = 0; x < width; x++, sum += SUM_FLOATS) {
      const Path path = tracer.follow(*camera, width, height, x, y);
      for (uint32_t i = 0; i < 3; i++) sum[i] += tinybvh_min(path.gathered[i], BRIGHTEST_SAMPLE);
      sum[3] += float(path.steps), sum[4] += float(path.rays), sum[5] += 1;
    }
}

// Follows the primary ray of one pixel and writes what happens to `out`.
// Returns the number of events; without `out` it only counts them.
API uint32_t lab_record(uint32_t index, const Camera* camera, uint32_t width, uint32_t height, uint32_t x, uint32_t y,
                        Event* out) {
  Recorder recorder;
  recorder.out = out;
  follow(sides[index], vec(camera->eye), pixelDirection(*camera, width, height, x, y), false, recorder);
  return recorder.count;
}

// TinyBVH's own closest hit, for the specs to check lab_trace against.
API float lab_reference_distance(uint32_t index, const float* origin, const float* direction) {
  Ray ray(vec(origin), vec(direction));
  sides[index].tree->Intersect(ray);
  return ray.hit.t;
}
