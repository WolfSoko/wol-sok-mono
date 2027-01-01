import { NodeWidth } from '../builders';

/**
 * How a ray walks each of TinyBVH's layouts, in WGSL. Every walk visits the
 * nodes in the same order as its twin in native/tinybvh.cpp, so both count the
 * same steps: change them together.
 */

const STACK_SIZE = 128;

/** What every walk shares: the slots, the vertices and the tests. */
const TESTS = /* wgsl */ `
const LEAF_BIT = 0x80000000u;
const STACK_SIZE = ${STACK_SIZE}u;
const FAR = 1e30;
const SMALLEST_DIRECTION = 1e-20;
const SMALLEST_DETERMINANT = 1e-12;

fn inverse(d: f32) -> f32 {
  if (abs(d) < SMALLEST_DIRECTION) {
    return select(1.0, -1.0, d < 0.0) / SMALLEST_DIRECTION;
  }
  return 1.0 / d;
}

fn enterBox(low: vec3f, high: vec3f, origin: vec3f, inv: vec3f, closest: f32) -> f32 {
  let a = (low - origin) * inv;
  let b = (high - origin) * inv;
  let n = min(a, b);
  let f = max(a, b);
  let enter = max(max(n.x, n.y), max(n.z, 0.0));
  let leave = min(min(f.x, f.y), min(f.z, closest));
  return select(FAR, enter, enter <= leave);
}

fn hitTriangle(triangle: u32, origin: vec3f, direction: vec3f) -> f32 {
  let a = vertices[triangle * 3u].xyz;
  let e1 = vertices[triangle * 3u + 1u].xyz - a;
  let e2 = vertices[triangle * 3u + 2u].xyz - a;
  let h = cross(direction, e2);
  let determinant = dot(e1, h);
  if (abs(determinant) < SMALLEST_DETERMINANT) { return FAR; }
  let f = 1.0 / determinant;
  let s = origin - a;
  let u = f * dot(s, h);
  if (u < 0.0 || u > 1.0) { return FAR; }
  let q = cross(s, e1);
  let v = f * dot(direction, q);
  if (v < 0.0 || u + v > 1.0) { return FAR; }
  let t = f * dot(e2, q);
  return select(FAR, t, t > 0.0);
}

/** What the walk has found so far. */
struct Walk { closest: f32, slot: u32, steps: u32, tests: u32 }

fn testSlot(walk: ptr<function, Walk>, slot: u32, origin: vec3f, direction: vec3f) {
  (*walk).tests++;
  let t = hitTriangle(slots[slot], origin, direction);
  if (t < (*walk).closest) {
    (*walk).closest = t;
    (*walk).slot = slot;
  }
}

fn byteOf(word: u32, index: u32) -> u32 { return (word >> (index * 8u)) & 255u; }

/** One side of four boxes, in a byte each. */
fn corner(x: u32, y: u32, z: u32, index: u32) -> vec3f {
  return vec3f(f32(byteOf(x, index)), f32(byteOf(y, index)), f32(byteOf(z, index)));
}
`;

/** `BVH_GPU`: two child boxes per node, the nearer child first. */
const WALK_2 = /* wgsl */ `
struct Node {
  leftMin: vec3f, left: u32,
  leftMax: vec3f, right: u32,
  rightMin: vec3f, unused0: u32,
  rightMax: vec3f, unused1: u32,
}
@group(0) @binding(1) var<storage, read> nodes: array<Node>;

const LEAF_COUNT_MASK = 127u;
const LEAF_FIRST_MASK = 0xffffffu;
var<private> stack: array<u32, STACK_SIZE>;

fn walkTree(walk: ptr<function, Walk>, origin: vec3f, direction: vec3f, inv: vec3f, anyHit: bool) {
  var stackSize = 0u;
  var current = 0u;
  loop {
    if ((current & LEAF_BIT) != 0u) {
      let count = (current >> 24u) & LEAF_COUNT_MASK;
      let first = current & LEAF_FIRST_MASK;
      for (var i = 0u; i < count; i++) { testSlot(walk, first + i, origin, direction); }
      if (anyHit && (*walk).slot != NO_HIT) { return; }
    } else {
      (*walk).steps++;
      let node = nodes[current];
      var near = node.left;
      var far = node.right;
      var nearEnter = enterBox(node.leftMin, node.leftMax, origin, inv, (*walk).closest);
      var farEnter = enterBox(node.rightMin, node.rightMax, origin, inv, (*walk).closest);
      if (nearEnter > farEnter) {
        let enter = nearEnter;
        nearEnter = farEnter;
        farEnter = enter;
        near = node.right;
        far = node.left;
      }
      if (nearEnter < FAR) {
        if (farEnter < FAR && stackSize < STACK_SIZE) {
          stack[stackSize] = far;
          stackSize++;
        }
        current = near;
        continue;
      }
    }
    if (stackSize == 0u) { return; }
    stackSize--;
    current = stack[stackSize];
  }
}
`;

/**
 * `BVH4_GPU`: a node is 4 blocks, its leaves' triangles follow it with 3
 * blocks each and hold their slot. Nearest child first.
 */
const WALK_4 = /* wgsl */ `
@group(0) @binding(1) var<storage, read> nodes: array<vec4u>;

var<private> stack: array<u32, STACK_SIZE>;

fn walkTree(walk: ptr<function, Walk>, origin: vec3f, direction: vec3f, inv: vec3f, anyHit: bool) {
  var stackSize = 0u;
  var current = 0u;
  loop {
    (*walk).steps++;
    let lowX = nodes[current];
    let highX = nodes[current + 1u];
    let rest = nodes[current + 2u];
    let children = nodes[current + 3u];
    let low = bitcast<vec3f>(lowX.xyz);
    let extent = bitcast<vec3f>(highX.xyz);
    var enter: array<f32, 4>;
    var info: array<u32, 4>;
    var count = 0u;
    for (var i = 0u; i < 4u; i++) {
      let child = children[i];
      if (child == 0u) { continue; }
      let boxLow = corner(lowX.w, rest.x, rest.z, i);
      let boxHigh = corner(highX.w, rest.y, rest.w, i);
      let distance = enterBox(low + boxLow * extent, low + boxHigh * extent, origin, inv, (*walk).closest);
      if (distance == FAR) { continue; }
      var place = count;
      count++;
      while (place > 0u && enter[place - 1u] > distance) {
        enter[place] = enter[place - 1u];
        info[place] = info[place - 1u];
        place--;
      }
      enter[place] = distance;
      info[place] = child;
    }
    var inner = 0u;
    for (var i = 0u; i < count; i++) {
      let child = info[i];
      if ((child & LEAF_BIT) == 0u) {
        info[inner] = child;
        inner++;
        continue;
      }
      // a hit in a nearer leaf may have made this one too far
      if (enter[i] > (*walk).closest) { continue; }
      let triangles = (child >> 16u) & 0x7fffu;
      let first = current + (child & 0xffffu);
      for (var t = 0u; t < triangles; t++) {
        testSlot(walk, nodes[first + t * 3u].w, origin, direction);
      }
      if (anyHit && (*walk).slot != NO_HIT) { return; }
    }
    while (inner > 0u && stackSize < STACK_SIZE) {
      inner--;
      stack[stackSize] = info[inner];
      stackSize++;
    }
    if (stackSize == 0u) { return; }
    stackSize--;
    current = stack[stackSize];
  }
}
`;

/**
 * `BVH8_CWBVH` after TinyBVH's kernel traverse_cwbvh.cl (MIT, Jacco Bikker),
 * itself after Ylitie et al. 2017: 8 boxes in 5 blocks, visited in the order
 * of the ray's octant. A group is a base address and a mask of children.
 */
const WALK_8 = /* wgsl */ `
@group(0) @binding(1) var<storage, read> nodes: array<vec4u>;

var<private> stack: array<vec2u, STACK_SIZE>;

fn walkTree(walk: ptr<function, Walk>, origin: vec3f, direction: vec3f, inv: vec3f, anyHit: bool) {
  let octant = 7u - (select(0u, 4u, direction.x < 0.0)
    | select(0u, 2u, direction.y < 0.0) | select(0u, 1u, direction.z < 0.0));
  var stackSize = 0u;
  var group = vec2u(0u, LEAF_BIT);
  loop {
    let bit = firstLeadingBit(group.y);
    let inner = group.y & 255u;
    group.y &= ~(1u << bit);
    if (group.y > 0x00ffffffu && stackSize < STACK_SIZE) {
      stack[stackSize] = group;
      stackSize++;
    }
    let place = (bit - 24u) ^ octant;
    let before = countOneBits(inner & ~(0xffffffffu << place));
    (*walk).steps++;
    let at = (group.x + before) * 5u;
    let n0 = nodes[at];
    let n1 = nodes[at + 1u];
    let n2 = nodes[at + 2u];
    let n3 = nodes[at + 3u];
    let n4 = nodes[at + 4u];
    let low = bitcast<vec3f>(n0.xyz);
    let extent = bitcast<vec3f>((vec3u(n0.w, n0.w >> 8u, n0.w >> 16u) & vec3u(255u)) << vec3u(23u));
    var found = 0u;
    for (var i = 0u; i < 8u; i++) {
      let word = i >> 2u;
      let lane = i & 3u;
      let meta_ = byteOf(n1[2u + word], lane);
      if (meta_ == 0u) { continue; }
      let boxLow = corner(n2[word], n2[2u + word], n3[word], lane);
      let boxHigh = corner(n3[2u + word], n4[word], n4[2u + word], lane);
      if (enterBox(low + boxLow * extent, low + boxHigh * extent, origin, inv, (*walk).closest) == FAR) {
        continue;
      }
      let index = meta_ & 31u;
      found |= (meta_ >> 5u) << select(index, index ^ octant, index >= 24u);
    }
    group = vec2u(n1.x, (found & 0xff000000u) | (n0.w >> 24u));
    var triangles = found & 0x00ffffffu;
    while (triangles != 0u) {
      let triangle = firstLeadingBit(triangles);
      triangles &= ~(1u << triangle);
      testSlot(walk, n1.y / 3u + triangle, origin, direction);
    }
    if (anyHit && (*walk).slot != NO_HIT) { return; }
    if (group.y <= 0x00ffffffu) {
      if (stackSize == 0u) { return; }
      stackSize--;
      group = stack[stackSize];
    }
  }
}
`;

const WALKS: Readonly<Record<NodeWidth, string>> = {
  2: WALK_2,
  4: WALK_4,
  8: WALK_8,
};

/** `walkTree` for that many boxes per node, with what it needs. */
export const walkShader = (width: NodeWidth): string => TESTS + WALKS[width];
