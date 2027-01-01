// TinyBVH behind a C interface for the BVH playground, compiled to
// tinybvh.wasm by tools/tinybvh/build-wasm.mjs. Rebuild after every change:
// a spec compares this file's hash with native/manifest.json.
//
// Besides the builders it holds the CPU ray tracer. Its traversal visits the
// nodes in the same order as src/lib/webgpu/traverse.wgsl.ts, so both count
// the same steps; change them together.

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
  uint32_t lit;
};
static_assert(sizeof(Hit) == 16, "HIT_BYTES");

struct Camera {
  float eye[3], forward[3], right[3], up[3], light[3];
};
static_assert(sizeof(Camera) == 60, "CAMERA_FLOATS");

BVH* tree = nullptr;
BVH_GPU* layout = nullptr;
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

Hit traverse(const bvhvec3& o, const bvhvec3& d, bool anyHit) {
  const bvhvec3 inv(inverse(d.x), inverse(d.y), inverse(d.z));
  float closest = FAR;
  uint32_t slot = NO_HIT, steps = 0, tests = 0;
  uint32_t stack[STACK_SIZE], stackSize = 0, current = 0;
  while (true) {
    if (current & LEAF_BIT) {
      const uint32_t count = (current >> LEAF_COUNT_SHIFT) & LEAF_COUNT_MASK;
      const uint32_t first = current & LEAF_FIRST_MASK;
      for (uint32_t i = 0; i < count; i++) {
        tests++;
        const float t = hitTriangle(tree->primIdx[first + i], o, d);
        if (t < closest) closest = t, slot = first + i;
      }
      if (anyHit && slot != NO_HIT) break;
    } else {
      steps++;
      const auto& node = layout->bvhNode[current];
      uint32_t near = node.left, far = node.right;
      float nearEnter = enterBox(node.lmin, node.lmax, o, inv, closest);
      float farEnter = enterBox(node.rmin, node.rmax, o, inv, closest);
      if (nearEnter > farEnter) tinybvh_swap(nearEnter, farEnter), tinybvh_swap(near, far);
      if (nearEnter < FAR) {
        if (farEnter < FAR && stackSize < STACK_SIZE) stack[stackSize++] = far;
        current = near;
        continue;
      }
    }
    if (stackSize == 0) break;
    current = stack[--stackSize];
  }
  return {closest, slot, tinybvh_min(steps, COUNTER_MAX) | (tinybvh_min(tests, COUNTER_MAX) << 16), 0};
}

void configure(BVHBuildSettings& settings, uint32_t builder) {
  settings.binnedBVH = builder == BINNED_SAH || builder == SBVH;
  settings.useSpatialSplits = builder == SBVH;
  settings.useFullSweep = builder == FULL_SWEEP_SAH;
  settings.useHPLOC = builder == HPLOC;
}

// Gives every triangle slot below `node` the label of its box at `level`.
void label(uint32_t nodeIndex, uint32_t depth, uint32_t level, uint32_t current, uint32_t* out) {
  const auto& node = tree->bvhNode[nodeIndex];
  if (depth <= level) current = nodeIndex;
  if (node.isLeaf()) {
    for (uint32_t i = 0; i < node.triCount; i++) out[node.leftFirst + i] = current;
    return;
  }
  label(node.leftFirst, depth + 1, level, current, out);
  label(node.leftFirst + 1, depth + 1, level, current, out);
}

}  // namespace

API void* lab_alloc(uint32_t bytes) { return aligned_alloc(64, (size_t(bytes) + 63) & ~size_t(63)); }
API void lab_free(void* memory) { free(memory); }

// Builds a tree over `count` triangles, 3 vertices of 4 floats each. The
// vertices stay the caller's and must outlive the tree.
API void lab_build(const bvhvec4* triangles, uint32_t count, uint32_t builder, uint32_t maxLeafTriangles) {
  delete layout;
  delete tree;
  vertices = triangles;
  tree = new BVH();
  layout = new BVH_GPU();
  configure(tree->settings, builder);
  if (builder == MIDPOINT) tree->BuildQuick(triangles, count);
  else tree->Build(triangles, count);
  if (builder == BONSAI_OPTIMIZED) tree->Optimize(OPTIMIZE_ITERATIONS);
  tree->SplitLeafs(tinybvh_max(1u, tinybvh_min(maxLeafTriangles, uint32_t(LEAF_COUNT_MASK))));
  tree->Compact();
  layout->ConvertFrom(*tree);
}

API const void* lab_nodes() { return layout->bvhNode; }
API uint32_t lab_node_count() { return layout->usedNodes; }
API const void* lab_slots() { return tree->primIdx; }
API uint32_t lab_slot_count() { return tree->idxCount; }
API float lab_sah_cost() { return tree->SAHCost(); }
API uint32_t lab_depth() { return tree->Depth(); }

API void lab_labels(uint32_t level, uint32_t* out) { label(0, 0, level, 0, out); }

// Traces the rows [firstRow, endRow) of a width × height image into `out`,
// which starts at firstRow.
API void lab_trace(const Camera* camera, uint32_t width, uint32_t height, uint32_t firstRow, uint32_t endRow, Hit* out) {
  const bvhvec3 eye = vec(camera->eye), light = vec(camera->light);
  for (uint32_t y = firstRow; y < endRow; y++)
    for (uint32_t x = 0; x < width; x++) {
      const float sx = (float(x) + 0.5f) / float(width) * 2.0f - 1.0f;
      const float sy = 1.0f - (float(y) + 0.5f) / float(height) * 2.0f;
      const bvhvec3 d = tinybvh_normalize(vec(camera->forward) + sx * vec(camera->right) + sy * vec(camera->up));
      Hit hit = traverse(eye, d, false);
      if (hit.slot != NO_HIT) {
        const bvhvec3 start = eye + hit.distance * d + SHADOW_OFFSET * (light - d);
        hit.lit = traverse(start, light, true).slot == NO_HIT ? 1 : 0;
      }
      *out++ = hit;
    }
}

// TinyBVH's own closest hit, for the specs to check lab_trace against.
API float lab_reference_distance(const float* origin, const float* direction) {
  Ray ray(vec(origin), vec(direction));
  tree->Intersect(ray);
  return ray.hit.t;
}
