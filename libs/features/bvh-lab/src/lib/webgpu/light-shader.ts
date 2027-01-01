import { NodeWidth } from '../builders';
import { LAMPS, SUM_FLOATS } from '../light/light';
import { MATERIAL_LIST } from '../scene/materials';
import { UNPACK_NORMAL, WORKGROUP_SIZE } from './shaders';
import { walkShader } from './walks';

/** Bytes of `LightFrame` below. */
export const LIGHT_FRAME_BYTES = 160;
/** Bytes of a path between two bounces. */
export const PATH_BYTES = 64;

/**
 * One bounce of the full light for every pixel of a part: a submission never
 * holds more than one ray ahead and two to the lights, whatever the bounces.
 * It repeats `PathTracer` in native/tinybvh.cpp: change both together.
 */
export const lightShader = (width: NodeWidth): string => /* wgsl */ `
struct LightFrame {
  eye: vec3f, width: u32,
  forward: vec3f, height: u32,
  right: vec3f, firstRow: u32,
  up: vec3f, firstColumn: u32,
  sunDirection: vec3f, sun: f32,
  sunColor: vec3f, lamps: f32,
  zenith: vec3f, bounces: f32,
  horizon: vec3f, pass_: f32,
  below: vec3f, unused: f32,
  bounce: u32, tileWidth: u32,
}
struct Path {
  origin: vec3f, random: u32,
  direction: vec3f, alive: u32,
  carried: vec3f, steps: u32,
  gathered: vec3f, rays: u32,
}
struct Surface { color: vec3f, kind: f32, rough: f32, coat: f32 }
struct Lamp { center: vec3f, radius: f32, color: vec3f }
// packed by surfaceFloats in light/light.ts
struct Scene {
  surfaces: array<Surface, ${MATERIAL_LIST.length}>,
  lamps: array<Lamp, ${LAMPS.length}>,
}

@group(0) @binding(0) var<uniform> frame: LightFrame;
@group(0) @binding(2) var<storage, read> slots: array<u32>;
@group(0) @binding(3) var<storage, read> vertices: array<vec4f>;
@group(0) @binding(4) var<storage, read> attributes: array<vec4u>;
@group(0) @binding(5) var<uniform> scene: Scene;
@group(0) @binding(6) var<storage, read_write> paths: array<Path>;
@group(0) @binding(7) var<storage, read_write> sums: array<f32>;

const NO_HIT = 0xffffffffu;
${walkShader(width)}
${UNPACK_NORMAL}

const METAL = 1.0;
const GLASS = 2.0;
const SUM_FLOATS = ${SUM_FLOATS}u;
const SURFACE_OFFSET = 2e-3;
const GLASS_INDEX = 1.5;
const HEAD_ON = 0.04;
const SUN_BLUR = 0.018;
const SUN_DISC = 6.0;
const SUN_DISC_EXPONENT = 500.0;
const LAMP_STRENGTH = 0.32;
const LAMP_SEEN = 0.12;
const LAMP_MIRRORED = 0.35;
const FEWEST_MIRRORED = 0.25;
const BRIGHTEST_SAMPLE = 6.0;

// the path this invocation works on
var<private> path: Path;

fn scramble(state: u32) -> u32 {
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}
fn advance(state: u32) -> u32 { return state * 747796405u + 2891336453u; }
fn next() -> f32 {
  let before = path.random;
  path.random = advance(before);
  return f32(scramble(before) >> 8u) / 16777216.0;
}
fn ball() -> vec3f {
  let z = next() * 2.0 - 1.0;
  let turn = next() * 6.2831853;
  let r = pow(next(), 1.0 / 3.0);
  let flat = sqrt(max(0.0, 1.0 - z * z));
  return r * vec3f(flat * cos(turn), flat * sin(turn), z);
}
fn towards(normal: vec3f, side: vec3f) -> vec3f {
  return select(normal, -normal, dot(normal, side) < 0.0);
}
fn fresnel(cosine: f32) -> f32 {
  return HEAD_ON + (1.0 - HEAD_ON) * pow(1.0 - cosine, 5.0);
}

fn shoot(origin: vec3f, direction: vec3f, anyHit: bool, far: f32) -> Walk {
  let inv = vec3f(inverse(direction.x), inverse(direction.y), inverse(direction.z));
  var walk = Walk(far, NO_HIT, 0u, 0u);
  walkTree(&walk, origin, direction, inv, anyHit);
  path.steps += min(walk.steps, 0xffffu);
  path.rays += 1u;
  return walk;
}

fn sky(direction: vec3f) -> vec3f {
  let base = select(
    mix(frame.horizon, frame.zenith, sqrt(max(direction.y, 0.0))),
    frame.below,
    direction.y < 0.0
  );
  let disc = pow(max(0.0, dot(direction, frame.sunDirection)), SUN_DISC_EXPONENT);
  return base + SUN_DISC * disc * frame.sunColor;
}

fn lightAt(point: vec3f, normal: vec3f) -> vec3f {
  var sum = (0.5 + 0.25 * normal.y) * (frame.horizon + frame.zenith) * 0.5;
  if (frame.sun > 0.0) {
    let to = normalize(frame.sunDirection + SUN_BLUR * ball());
    let facing = dot(normal, to);
    if (facing > 0.0) {
      if (shoot(point, to, true, FAR).slot == NO_HIT) { sum += facing * frame.sunColor; }
    }
  }
  if (frame.lamps > 0.0) {
    let lamp = scene.lamps[min(i32(next() * frame.lamps), i32(frame.lamps) - 1)];
    let way = lamp.center + lamp.radius * ball() - point;
    let distance = length(way);
    let facing = dot(normal, way) / distance;
    if (facing > 0.0) {
      if (shoot(point, way / distance, true, distance).slot == NO_HIT) {
        sum += facing / (distance * distance) * LAMP_STRENGTH * frame.lamps * lamp.color;
      }
    }
  }
  return sum;
}

fn advancePath() {
  let origin = path.origin;
  let direction = path.direction;
  let walk = shoot(origin, direction, false, FAR);
  path.alive = 0u;
  var nearest = walk.closest;
  var seen = -1;
  for (var i = 0; i < i32(frame.lamps); i++) {
    let to = scene.lamps[i].center - origin;
    let along = dot(to, direction);
    let beside = dot(to, to) - along * along;
    let r2 = scene.lamps[i].radius * scene.lamps[i].radius;
    if (along <= 0.0 || beside >= r2) { continue; }
    let distance = along - sqrt(r2 - beside);
    if (distance > 0.0 && distance < nearest) { nearest = distance; seen = i; }
  }
  if (seen >= 0) {
    path.gathered += select(LAMP_SEEN, LAMP_MIRRORED, frame.bounce > 0u) * path.carried * scene.lamps[seen].color;
    return;
  }
  if (walk.slot == NO_HIT) {
    path.gathered += path.carried * sky(direction);
    return;
  }
  let triangle = slots[walk.slot];
  let packed = attributes[triangle];
  let surface = scene.surfaces[packed.w];
  let point = origin + nearest * direction;
  let a = vertices[triangle * 3u].xyz;
  let e1 = vertices[triangle * 3u + 1u].xyz - a;
  let e2 = vertices[triangle * 3u + 2u].xyz - a;
  let across = cross(e1, e2);
  let area = dot(across, across);
  let u = dot(cross(point - a, e2), across) / area;
  let v = dot(cross(e1, point - a), across) / area;
  let first = unpackNormal(packed.x);
  let inside = dot(first, direction) > 0.0;
  let face = normalize(select(across, -across, dot(across, direction) > 0.0));
  var normal = normalize((1.0 - u - v) * towards(first, face)
    + u * towards(unpackNormal(packed.y), face)
    + v * towards(unpackNormal(packed.z), face));
  if (dot(normal, direction) > 0.0) { normal = face; }
  let cosine = min(1.0, -dot(direction, normal));
  let before = point + SURFACE_OFFSET * face;
  if (surface.kind == GLASS) {
    let eta = select(1.0 / GLASS_INDEX, GLASS_INDEX, inside);
    let k = 1.0 - eta * eta * (1.0 - cosine * cosine);
    let mirrored = fresnel(select(cosine, sqrt(max(k, 0.0)), inside));
    path.alive = 1u;
    // the random number is taken only when it decides, as in C++
    var back = k < 0.0;
    if (!back) { back = next() < mirrored; }
    if (back) {
      path.origin = before;
      path.direction = reflect(direction, normal);
      return;
    }
    path.origin = point - SURFACE_OFFSET * face;
    path.direction = normalize(eta * direction + (eta * cosine - sqrt(k)) * normal);
    if (!inside) { path.carried *= surface.color; }
    return;
  }
  let metal = surface.kind == METAL;
  if (!metal) { path.gathered += path.carried * surface.color * lightAt(before, normal); }
  let strength = select(surface.coat * fresnel(cosine), 1.0, metal);
  if (strength <= 0.0) { return; }
  let chance = select(max(FEWEST_MIRRORED, strength), 1.0, metal);
  if (next() >= chance) { return; }
  path.carried *= select(vec3f(strength / chance), surface.color, metal);
  var away = reflect(direction, normal) + surface.rough * ball();
  let under = dot(away, face);
  if (under < 0.0) { away -= 2.0 * under * face; }
  path.origin = before;
  path.direction = normalize(away);
  path.alive = 1u;
}

fn start(pixel: vec2u) {
  path = Path();
  path.random = scramble(advance(pixel.y * frame.width + pixel.x
    + scramble(advance(u32(frame.pass_)))));
  let right = (f32(pixel.x) + next()) / f32(frame.width) * 2.0 - 1.0;
  let down = (f32(pixel.y) + next()) / f32(frame.height) * 2.0 - 1.0;
  path.origin = frame.eye;
  path.direction = normalize(frame.forward + right * frame.right - down * frame.up);
  path.carried = vec3f(1.0);
  path.alive = 1u;
}

@compute @workgroup_size(${WORKGROUP_SIZE}, ${WORKGROUP_SIZE})
fn bounce(@builtin(global_invocation_id) id: vec3u) {
  let pixel = id.xy + vec2u(frame.firstColumn, frame.firstRow);
  if (pixel.x >= frame.width || pixel.y >= frame.height) { return; }
  // the paths of one part only: all of them would need 130 MB in full HD
  let index = id.y * frame.tileWidth + id.x;
  if (frame.bounce == 0u) { start(pixel); } else { path = paths[index]; }
  if (path.alive == 1u) { advancePath(); }
  paths[index] = path;
  if (frame.bounce == u32(frame.bounces)) {
    let at = (pixel.y * frame.width + pixel.x) * SUM_FLOATS;
    let sample = min(path.gathered, vec3f(BRIGHTEST_SAMPLE));
    sums[at] += sample.x;
    sums[at + 1u] += sample.y;
    sums[at + 2u] += sample.z;
    sums[at + 3u] += f32(path.steps);
    sums[at + 4u] += f32(path.rays);
    sums[at + 5u] += 1.0;
  }
}
`;
