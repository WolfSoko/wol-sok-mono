import { HEATMAP_STOPS } from '../heatmap';
import { LAYER_IDS } from '../layers';
import { MATERIAL_LIST } from '../scene/materials';
import { Vec3 } from '../scene/vec3';
import { LIGHTING } from '../shade';

/** Pixels a workgroup traces, across and down. */
export const WORKGROUP_SIZE = 8;
/** Bytes of the shaders' `Frame`. */
export const FRAME_BYTES = 128;

const vec3 = (value: Vec3): string => `vec3f(${value.join(', ')})`;
const constants = (entries: Readonly<Record<string, number | Vec3>>): string =>
  Object.entries(entries)
    .map(([name, value]) =>
      typeof value === 'number'
        ? `const ${name}: f32 = ${value};`
        : `const ${name} = ${vec3(value)};`
    )
    .join('\n');

const FRAME = /* wgsl */ `
struct Frame {
  eye: vec3f, width: u32,
  forward: vec3f, height: u32,
  right: vec3f, firstRow: u32,
  up: vec3f, layer: u32,
  light: vec3f, blend: f32,
  maxSteps: f32, maxTests: f32, scaleX: f32, scaleY: f32,
}
struct Hit { distance: f32, slot: u32, counters: u32, lit: u32 }

const NO_HIT = 0xffffffffu;
const COUNTER_MAX = 0xffffu;

fn pixelDirection(frame: Frame, pixel: vec2u) -> vec3f {
  let sx = (f32(pixel.x) + 0.5) / f32(frame.width) * 2.0 - 1.0;
  let sy = 1.0 - (f32(pixel.y) + 0.5) / f32(frame.height) * 2.0;
  return normalize(frame.forward + sx * frame.right + sy * frame.up);
}
`;

/**
 * Traces the primary and the shadow rays. The walk visits the nodes in the
 * same order as `traverse` in native/tinybvh.cpp, so both count the same.
 */
export const TRACE_SHADER = /* wgsl */ `
${FRAME}
struct Node {
  leftMin: vec3f, left: u32,
  leftMax: vec3f, right: u32,
  rightMin: vec3f, unused0: u32,
  rightMax: vec3f, unused1: u32,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> nodes: array<Node>;
@group(0) @binding(2) var<storage, read> slots: array<u32>;
@group(0) @binding(3) var<storage, read> vertices: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> hits: array<Hit>;

const LEAF_BIT = 0x80000000u;
const LEAF_COUNT_MASK = 127u;
const LEAF_FIRST_MASK = 0xffffffu;
const STACK_SIZE = 128u;
const FAR = 1e30;
const SMALLEST_DIRECTION = 1e-20;
const SMALLEST_DETERMINANT = 1e-12;
const SHADOW_OFFSET = 2e-3;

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

var<private> stack: array<u32, STACK_SIZE>;

fn traverse(origin: vec3f, direction: vec3f, anyHit: bool) -> Hit {
  let inv = vec3f(inverse(direction.x), inverse(direction.y), inverse(direction.z));
  var closest = FAR;
  var slot = NO_HIT;
  var steps = 0u;
  var tests = 0u;
  var stackSize = 0u;
  var current = 0u;
  loop {
    if ((current & LEAF_BIT) != 0u) {
      let count = (current >> 24u) & LEAF_COUNT_MASK;
      let first = current & LEAF_FIRST_MASK;
      for (var i = 0u; i < count; i++) {
        tests++;
        let t = hitTriangle(slots[first + i], origin, direction);
        if (t < closest) {
          closest = t;
          slot = first + i;
        }
      }
      if (anyHit && slot != NO_HIT) { break; }
    } else {
      steps++;
      let node = nodes[current];
      var near = node.left;
      var far = node.right;
      var nearEnter = enterBox(node.leftMin, node.leftMax, origin, inv, closest);
      var farEnter = enterBox(node.rightMin, node.rightMax, origin, inv, closest);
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
    if (stackSize == 0u) { break; }
    stackSize--;
    current = stack[stackSize];
  }
  let counters = min(steps, COUNTER_MAX) | (min(tests, COUNTER_MAX) << 16u);
  return Hit(closest, slot, counters, 0u);
}

@compute @workgroup_size(${WORKGROUP_SIZE}, ${WORKGROUP_SIZE})
fn trace(@builtin(global_invocation_id) id: vec3u) {
  let pixel = vec2u(id.x, id.y + frame.firstRow);
  if (pixel.x >= frame.width || pixel.y >= frame.height) { return; }
  let direction = pixelDirection(frame, pixel);
  var hit = traverse(frame.eye, direction, false);
  if (hit.slot != NO_HIT) {
    let start = frame.eye + hit.distance * direction
      + SHADOW_OFFSET * (frame.light - direction);
    hit.lit = select(0u, 1u, traverse(start, frame.light, true).slot == NO_HIT);
  }
  hits[pixel.y * frame.width + pixel.x] = hit;
}
`;

const LAYER_CONSTANTS = LAYER_IDS.map(
  (id, code) => `const LAYER_${id.toUpperCase()} = ${code}u;`
).join('\n');

const MATERIALS = `
struct Material { color: vec3f, metal: f32, gloss: f32 }
const materials = array<Material, ${MATERIAL_LIST.length}>(
  ${MATERIAL_LIST.map(
    ({ color, metal, gloss }) => `Material(${vec3(color)}, ${metal}, ${gloss})`
  ).join(',\n  ')}
);
const heatmap = array<vec3f, ${HEATMAP_STOPS.length}>(
  ${HEATMAP_STOPS.map(vec3).join(', ')}
);
`;

/** Turns hits into colours: shade.ts in WGSL. */
export const DRAW_SHADER = /* wgsl */ `
${FRAME}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> slots: array<u32>;
@group(0) @binding(2) var<storage, read> vertices: array<vec4f>;
@group(0) @binding(3) var<storage, read> attributes: array<vec4u>;
@group(0) @binding(4) var<storage, read> labels: array<u32>;
@group(0) @binding(5) var<storage, read> hits: array<Hit>;

${constants(LIGHTING)}
${LAYER_CONSTANTS}
${MATERIALS}

fn sky(direction: vec3f) -> vec3f {
  let up = direction.y;
  var base = mix(horizon, zenith, sqrt(max(up, 0.0)));
  if (up < 0.0) { base = mix(horizon, below, min(1.0, -up * 4.0)); }
  return base + sun * pow(max(0.0, dot(direction, frame.light)), 400.0);
}

fn hashColor(value: u32) -> vec3f {
  var hash = (value + 1u) * 0x9e3779b1u;
  hash = (hash ^ (hash >> 15u)) * 0x85ebca77u;
  hash ^= hash >> 13u;
  let parts = vec3f(vec3u(hash, hash >> 8u, hash >> 16u) & vec3u(255u));
  return 0.15 + 0.8 * parts / 255.0;
}

fn heat(value: f32) -> vec3f {
  let position = clamp(value, 0.0, 1.0) * ${HEATMAP_STOPS.length - 1}.0;
  let index = min(${HEATMAP_STOPS.length - 2}u, u32(position));
  var stops = heatmap;
  return mix(stops[index], stops[index + 1u], position - f32(index));
}

fn unpackNormal(bits: u32) -> vec3f {
  let p = unpack2x16snorm(bits);
  let z = 1.0 - abs(p.x) - abs(p.y);
  let signs = select(vec2f(1.0), vec2f(-1.0), p < vec2f(0.0));
  return normalize(vec3f(select(p, (1.0 - abs(p.yx)) * signs, z < 0.0), z));
}

fn towards(normal: vec3f, side: vec3f) -> vec3f {
  return select(normal, -normal, dot(normal, side) < 0.0);
}

fn normalAt(triangle: u32, packed: vec4u, point: vec3f, view: vec3f) -> vec3f {
  let a = vertices[triangle * 3u].xyz;
  let e1 = vertices[triangle * 3u + 1u].xyz - a;
  let e2 = vertices[triangle * 3u + 2u].xyz - a;
  let face = cross(e1, e2);
  let area = dot(face, face);
  let offset = point - a;
  let u = dot(cross(offset, e2), face) / area;
  let v = dot(cross(e1, offset), face) / area;
  let facing = select(face, -face, dot(face, view) > 0.0);
  return normalize(
    (1.0 - u - v) * towards(unpackNormal(packed.x), facing)
    + u * towards(unpackNormal(packed.y), facing)
    + v * towards(unpackNormal(packed.z), facing));
}

fn sunlit(material: Material, normal: vec3f, view: vec3f, hit: Hit) -> vec3f {
  let lit = f32(hit.lit);
  let diffuse = material.color * (mix(groundLight, skyLight, normal.y * 0.5 + 0.5)
    + sun * max(0.0, dot(normal, frame.light)) * lit);
  let reflection = material.color * sky(reflect(view, normal));
  let halfway = normalize(frame.light - view);
  let highlight = material.gloss * lit
    * pow(max(0.0, dot(normal, halfway)), glossExponent);
  return mix(mix(diffuse, reflection, material.metal) + highlight, horizon,
    1.0 - exp(-hit.distance * haze));
}

fn toScreen(color: vec3f) -> vec3f {
  return pow(clamp(color, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / gamma));
}

fn countersOr(hit: Hit, other: vec3f) -> vec3f {
  switch (frame.layer) {
    case LAYER_STEPS: { return heat(f32(hit.counters & COUNTER_MAX) / frame.maxSteps); }
    case LAYER_TESTS: { return heat(f32(hit.counters >> 16u) / frame.maxTests); }
    default: { return other; }
  }
}

fn shade(hit: Hit, view: vec3f) -> vec3f {
  if (hit.slot != NO_HIT && hit.distance == 0.0) { return untraced; }
  let blend = select(frame.blend, 0.0, frame.layer == LAYER_FINAL);
  if (hit.slot == NO_HIT) {
    return mix(toScreen(sky(view)), countersOr(hit, vec3f(0.0)), blend);
  }
  let triangle = slots[hit.slot];
  let packed = attributes[triangle];
  let normal = normalAt(triangle, packed, frame.eye + hit.distance * view, view);
  var list = materials;
  let final_ = toScreen(sunlit(list[packed.w], normal, view, hit));
  let flat_ = 0.45 + 0.55 * max(0.0, -dot(normal, view));
  var layer = countersOr(hit, final_);
  switch (frame.layer) {
    case LAYER_LEVEL: {
      layer = hashColor(labels[min(hit.slot, arrayLength(&labels) - 1u)]) * flat_;
    }
    case LAYER_DEPTH: { layer = vec3f(exp(-hit.distance / depthScale)); }
    case LAYER_NORMALS: { layer = normal * 0.5 + 0.5; }
    case LAYER_TRIANGLES: { layer = hashColor(triangle) * flat_; }
    default: {}
  }
  return mix(final_, layer, blend);
}

@vertex
fn cover(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn draw(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let size = vec2u(frame.width, frame.height);
  let pixel = min(vec2u(position.xy * vec2f(frame.scaleX, frame.scaleY)), size - 1u);
  let hit = hits[pixel.y * frame.width + pixel.x];
  return vec4f(shade(hit, pixelDirection(frame, pixel)), 1.0);
}
`;
