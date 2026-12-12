import { FluidKernel } from '../kernel-graph';

/**
 * WGSL of the WebGPU backend. Every kernel is a compute shader with the
 * entry point `main` over the cells of `dst`; it reads `srcA` and `srcB`
 * and the uniforms of `KernelParams` (`params`). Row 0 is the bottom of
 * the fluid, as in the WebGL2 backend.
 */

/** Byte size of `Params`, padded to WGSL's 16-byte struct alignment. */
export const KERNEL_PARAMS_BYTES = 64;
/** Workgroup edge of every kernel. */
export const WORKGROUP_SIZE = 8;

const HEADER = `
struct Params {
  texel: vec2f,
  point: vec2f,
  value: vec4f,
  dt: f32,
  aspect: f32,
  radius: f32,
  dissipation: f32,
  amount: f32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var srcA: texture_2d<f32>;
@group(0) @binding(2) var srcB: texture_2d<f32>;
@group(0) @binding(3) var linearSampler: sampler;
@group(0) @binding(4) var dst: texture_storage_2d<rgba16float, write>;

fn loadA(p: vec2i) -> vec4f {
  let last = vec2i(textureDimensions(srcA)) - vec2i(1);
  return textureLoad(srcA, clamp(p, vec2i(0), last), 0);
}

fn loadB(p: vec2i) -> vec4f {
  let last = vec2i(textureDimensions(srcB)) - vec2i(1);
  return textureLoad(srcB, clamp(p, vec2i(0), last), 0);
}

fn uvOf(p: vec2i) -> vec2f {
  return (vec2f(p) + 0.5) / vec2f(textureDimensions(dst));
}

const LEFT = vec2i(-1, 0);
const RIGHT = vec2i(1, 0);
const UP = vec2i(0, 1);
const DOWN = vec2i(0, -1);
`;

const ENTRY = `
@compute @workgroup_size(${WORKGROUP_SIZE}, ${WORKGROUP_SIZE})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(dst);
  if (id.x >= size.x || id.y >= size.y) {
    return;
  }
  let p = vec2i(id.xy);
  textureStore(dst, p, cell(p));
}
`;

function kernel(body: string): string {
  return `${HEADER}\nfn cell(p: vec2i) -> vec4f {\n${body}\n}\n${ENTRY}`;
}

export const WEBGPU_KERNEL_SHADERS: Readonly<Record<FluidKernel, string>> = {
  splat: kernel(`
  var d = uvOf(p) - params.point;
  d.x *= params.aspect;
  let strength = exp(-dot(d, d) / params.radius);
  return vec4f(loadA(p).xyz + params.value.xyz * strength, 1.0);`),

  curl: kernel(`
  let left = loadA(p + LEFT).y;
  let right = loadA(p + RIGHT).y;
  let top = loadA(p + UP).x;
  let bottom = loadA(p + DOWN).x;
  return vec4f(0.5 * (right - left - top + bottom), 0.0, 0.0, 1.0);`),

  vorticity: kernel(`
  let left = loadB(p + LEFT).x;
  let right = loadB(p + RIGHT).x;
  let top = loadB(p + UP).x;
  let bottom = loadB(p + DOWN).x;
  let center = loadB(p).x;
  var force = 0.5 * vec2f(abs(top) - abs(bottom), abs(right) - abs(left));
  force = force / (length(force) + 0.0001) * params.amount * center;
  force.y = -force.y;
  let velocity = loadA(p).xy + force * params.dt;
  return vec4f(clamp(velocity, vec2f(-1000.0), vec2f(1000.0)), 0.0, 1.0);`),

  diffuse: kernel(`
  let neighbours = loadB(p + LEFT).xy + loadB(p + RIGHT).xy
    + loadB(p + UP).xy + loadB(p + DOWN).xy;
  let velocity = (loadA(p).xy + params.amount * neighbours) / (1.0 + 4.0 * params.amount);
  return vec4f(velocity, 0.0, 1.0);`),

  divergence: kernel(`
  let size = vec2i(textureDimensions(srcA));
  let center = loadA(p).xy;
  // the walls reflect: no flow through the edges
  let left = select(loadA(p + LEFT).x, -center.x, p.x == 0);
  let right = select(loadA(p + RIGHT).x, -center.x, p.x == size.x - 1);
  let top = select(loadA(p + UP).y, -center.y, p.y == size.y - 1);
  let bottom = select(loadA(p + DOWN).y, -center.y, p.y == 0);
  return vec4f(0.5 * (right - left + top - bottom), 0.0, 0.0, 1.0);`),

  scale: kernel(`
  return loadA(p) * params.amount;`),

  pressure: kernel(`
  let neighbours = loadA(p + LEFT).x + loadA(p + RIGHT).x
    + loadA(p + UP).x + loadA(p + DOWN).x;
  let divergence = loadB(p).x;
  return vec4f((neighbours - divergence) * 0.25, 0.0, 0.0, 1.0);`),

  'gradient-subtract': kernel(`
  let left = loadA(p + LEFT).x;
  let right = loadA(p + RIGHT).x;
  let top = loadA(p + UP).x;
  let bottom = loadA(p + DOWN).x;
  let velocity = loadB(p).xy - 0.5 * vec2f(right - left, top - bottom);
  return vec4f(velocity, 0.0, 1.0);`),

  advect: kernel(`
  let uv = uvOf(p);
  let velocity = textureSampleLevel(srcA, linearSampler, uv, 0.0).xy;
  let source = uv - params.dt * velocity * params.texel;
  return textureSampleLevel(srcB, linearSampler, source, 0.0) / (1.0 + params.dissipation * params.dt);`),
};

/** Byte size of `Display`. */
export const DISPLAY_PARAMS_BYTES = 32;

/** Draws the dye over the background, lit from its gradient if wanted. */
export const WEBGPU_DISPLAY_SHADER = `
struct Display {
  background: vec4f,
  dyeTexel: vec2f,
  brightness: f32,
  shading: f32,
}

@group(0) @binding(0) var<uniform> display: Display;
@group(0) @binding(1) var dye: texture_2d<f32>;
@group(0) @binding(2) var dyeSampler: sampler;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vertexMain(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  var out: VertexOut;
  out.position = vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
  out.uv = corner;
  return out;
}

fn lum(uv: vec2f, offset: vec2f) -> f32 {
  return length(textureSampleLevel(dye, dyeSampler, uv + offset * display.dyeTexel, 0.0).rgb);
}

@fragment
fn fragmentMain(input: VertexOut) -> @location(0) vec4f {
  var color = textureSampleLevel(dye, dyeSampler, input.uv, 0.0).rgb;
  if (display.shading > 0.5) {
    let dx = lum(input.uv, vec2f(1.0, 0.0)) - lum(input.uv, vec2f(-1.0, 0.0));
    let dy = lum(input.uv, vec2f(0.0, 1.0)) - lum(input.uv, vec2f(0.0, -1.0));
    let normal = normalize(vec3f(dx, dy, length(display.dyeTexel)));
    color *= clamp(normal.z + 0.7, 0.7, 1.0);
  }
  color *= display.brightness;
  let cover = clamp(max(color.r, max(color.g, color.b)), 0.0, 1.0);
  return vec4f(clamp(color + display.background.rgb * (1.0 - cover), vec3f(0.0), vec3f(1.0)), 1.0);
}
`;
