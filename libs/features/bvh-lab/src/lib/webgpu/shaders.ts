import { NodeWidth } from '../builders';
import { HEATMAP_STOPS } from '../heatmap';
import { LAYER_IDS } from '../layers';
import { SUM_FLOATS } from '../light/light';
import { MATERIAL_LIST } from '../scene/materials';
import { Vec3 } from '../scene/vec3';
import { LIGHTING } from '../shade';
import { walkShader } from './walks';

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
  firstColumn: u32, litWidth: u32, litHeight: u32, maxAllSteps: f32,
  litScaleX: f32, litScaleY: f32,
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

export const UNPACK_NORMAL = /* wgsl */ `
fn unpackNormal(bits: u32) -> vec3f {
  let p = unpack2x16snorm(bits);
  let z = 1.0 - abs(p.x) - abs(p.y);
  let signs = select(vec2f(1.0), vec2f(-1.0), p < vec2f(0.0));
  return normalize(vec3f(select(p, (1.0 - abs(p.yx)) * signs, z < 0.0), z));
}
`;

/** Traces the primary and the shadow rays through a tree of that width. */
export const traceShader = (width: NodeWidth): string => /* wgsl */ `
${FRAME}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(2) var<storage, read> slots: array<u32>;
@group(0) @binding(3) var<storage, read> vertices: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> hits: array<Hit>;
${walkShader(width)}

// keeps a shadow ray from hitting the triangle it starts on
const SHADOW_OFFSET = 2e-3;

fn traverse(origin: vec3f, direction: vec3f, anyHit: bool) -> Hit {
  let inv = vec3f(inverse(direction.x), inverse(direction.y), inverse(direction.z));
  var walk = Walk(FAR, NO_HIT, 0u, 0u);
  walkTree(&walk, origin, direction, inv, anyHit);
  let counters = min(walk.steps, COUNTER_MAX) | (min(walk.tests, COUNTER_MAX) << 16u);
  return Hit(walk.closest, walk.slot, counters, 0u);
}

@compute @workgroup_size(${WORKGROUP_SIZE}, ${WORKGROUP_SIZE})
fn trace(@builtin(global_invocation_id) id: vec3u) {
  let pixel = id.xy + vec2u(frame.firstColumn, frame.firstRow);
  if (pixel.x >= frame.width || pixel.y >= frame.height) { return; }
  let direction = pixelDirection(frame, pixel);
  var hit = traverse(frame.eye, direction, false);
  if (hit.slot != NO_HIT) {
    let start = frame.eye + hit.distance * direction
      + SHADOW_OFFSET * (frame.light - direction);
    let shadow = traverse(start, frame.light, true);
    hit.lit = ((shadow.counters & COUNTER_MAX) << 1u) | select(0u, 1u, shadow.slot == NO_HIT);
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
// the full light; something else while litWidth is 0
@group(0) @binding(6) var<storage, read> sums: array<f32>;

const SUM_FLOATS = ${SUM_FLOATS}u;

// the average of a pixel's samples, if there are any
struct Sample { color: vec3f, steps: f32, there: bool }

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

${UNPACK_NORMAL}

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
  let lit = f32(hit.lit & 1u);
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

fn develop(color: vec3f) -> vec3f {
  let x = color * exposure;
  return toScreen(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14));
}

fn sampleAt(position: vec2f) -> Sample {
  if (frame.litWidth == 0u) { return Sample(); }
  let size = vec2u(frame.litWidth, frame.litHeight);
  let pixel = min(vec2u(position * vec2f(frame.litScaleX, frame.litScaleY)), size - 1u);
  let at = (pixel.y * size.x + pixel.x) * SUM_FLOATS;
  let samples = sums[at + 5u];
  if (samples == 0.0) { return Sample(); }
  return Sample(
    vec3f(sums[at], sums[at + 1u], sums[at + 2u]) / samples,
    sums[at + 3u] / samples,
    true
  );
}

fn countersOr(hit: Hit, allSteps: f32, other: vec3f) -> vec3f {
  switch (frame.layer) {
    case LAYER_ALLSTEPS: { return heat(allSteps / frame.maxAllSteps); }
    case LAYER_STEPS: { return heat(f32(hit.counters & COUNTER_MAX) / frame.maxSteps); }
    case LAYER_TESTS: { return heat(f32(hit.counters >> 16u) / frame.maxTests); }
    default: { return other; }
  }
}

fn shade(hit: Hit, view: vec3f, full: Sample) -> vec3f {
  let blend = select(frame.blend, 0.0, frame.layer == LAYER_FINAL);
  let developed = develop(full.color);
  if (full.there && blend == 0.0) { return developed; }
  if (hit.slot != NO_HIT && hit.distance == 0.0) {
    return select(untraced, developed, full.there);
  }
  let allSteps = select(
    f32((hit.counters & COUNTER_MAX) + (hit.lit >> 1u)), full.steps, full.there);
  if (hit.slot == NO_HIT) {
    let background = select(toScreen(sky(view)), developed, full.there);
    return mix(background, countersOr(hit, allSteps, vec3f(0.0)), blend);
  }
  let triangle = slots[hit.slot];
  let packed = attributes[triangle];
  let normal = normalAt(triangle, packed, frame.eye + hit.distance * view, view);
  var list = materials;
  let simple = toScreen(sunlit(list[packed.w], normal, view, hit));
  let final_ = select(simple, developed, full.there);
  let flat_ = 0.45 + 0.55 * max(0.0, -dot(normal, view));
  var layer = countersOr(hit, allSteps, final_);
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
  let full = sampleAt(position.xy);
  return vec4f(shade(hit, pixelDirection(frame, pixel), full), 1.0);
}
`;
