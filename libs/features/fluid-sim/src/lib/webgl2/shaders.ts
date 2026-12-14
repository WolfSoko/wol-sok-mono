import { FluidKernel } from '../kernel-graph';

/**
 * GLSL ES 3.00 of the WebGL2 backend. Every kernel reads its inputs from
 * `uA` and `uB` and the uniforms of `KernelParams` by the same names
 * (`uTexel`, `uPoint`, `uValue`, `uDt`, `uAspect`, `uRadius`,
 * `uDissipation`, `uAmount`); it is drawn as one triangle covering the
 * output grid. Coordinates run 0–1, origin bottom left.
 */

/** A triangle covering the viewport, without any vertex buffer. */
export const FULLSCREEN_VERTEX_SHADER = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = corner;
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}
`;

const HEADER = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uA;
uniform sampler2D uB;
uniform vec2 uTexel;
uniform vec2 uPoint;
uniform vec4 uValue;
uniform float uDt;
uniform float uAspect;
uniform float uRadius;
uniform float uDissipation;
uniform float uAmount;
vec4 a(vec2 offset) { return texture(uA, vUv + offset * uTexel); }
vec4 b(vec2 offset) { return texture(uB, vUv + offset * uTexel); }
`;

function kernel(body: string): string {
  return `${HEADER}void main() {\n${body}\n}\n`;
}

export const WEBGL2_KERNEL_SHADERS: Readonly<Record<FluidKernel, string>> = {
  splat: kernel(`
  vec2 d = vUv - uPoint;
  d.x *= uAspect;
  float strength = exp(-dot(d, d) / uRadius);
  outColor = vec4(texture(uA, vUv).xyz + uValue.xyz * strength, 1.0);`),

  curl: kernel(`
  float left = a(vec2(-1.0, 0.0)).y;
  float right = a(vec2(1.0, 0.0)).y;
  float top = a(vec2(0.0, 1.0)).x;
  float bottom = a(vec2(0.0, -1.0)).x;
  outColor = vec4(0.5 * (right - left - top + bottom), 0.0, 0.0, 1.0);`),

  vorticity: kernel(`
  float left = b(vec2(-1.0, 0.0)).x;
  float right = b(vec2(1.0, 0.0)).x;
  float top = b(vec2(0.0, 1.0)).x;
  float bottom = b(vec2(0.0, -1.0)).x;
  float center = b(vec2(0.0)).x;
  vec2 force = 0.5 * vec2(abs(top) - abs(bottom), abs(right) - abs(left));
  force = force / (length(force) + 0.0001) * uAmount * center;
  force.y = -force.y;
  vec2 velocity = a(vec2(0.0)).xy + force * uDt;
  outColor = vec4(clamp(velocity, -1000.0, 1000.0), 0.0, 1.0);`),

  diffuse: kernel(`
  vec2 neighbours = b(vec2(-1.0, 0.0)).xy + b(vec2(1.0, 0.0)).xy
    + b(vec2(0.0, 1.0)).xy + b(vec2(0.0, -1.0)).xy;
  vec2 velocity = (a(vec2(0.0)).xy + uAmount * neighbours) / (1.0 + 4.0 * uAmount);
  outColor = vec4(velocity, 0.0, 1.0);`),

  divergence: kernel(`
  vec2 center = a(vec2(0.0)).xy;
  float left = a(vec2(-1.0, 0.0)).x;
  float right = a(vec2(1.0, 0.0)).x;
  float top = a(vec2(0.0, 1.0)).y;
  float bottom = a(vec2(0.0, -1.0)).y;
  // the walls reflect: no flow through the edges
  if (vUv.x - uTexel.x < 0.0) { left = -center.x; }
  if (vUv.x + uTexel.x > 1.0) { right = -center.x; }
  if (vUv.y + uTexel.y > 1.0) { top = -center.y; }
  if (vUv.y - uTexel.y < 0.0) { bottom = -center.y; }
  outColor = vec4(0.5 * (right - left + top - bottom), 0.0, 0.0, 1.0);`),

  scale: kernel(`
  outColor = a(vec2(0.0)) * uAmount;`),

  pressure: kernel(`
  float neighbours = a(vec2(-1.0, 0.0)).x + a(vec2(1.0, 0.0)).x
    + a(vec2(0.0, 1.0)).x + a(vec2(0.0, -1.0)).x;
  float divergence = b(vec2(0.0)).x;
  outColor = vec4((neighbours - divergence) * 0.25, 0.0, 0.0, 1.0);`),

  'gradient-subtract': kernel(`
  float left = a(vec2(-1.0, 0.0)).x;
  float right = a(vec2(1.0, 0.0)).x;
  float top = a(vec2(0.0, 1.0)).x;
  float bottom = a(vec2(0.0, -1.0)).x;
  vec2 velocity = b(vec2(0.0)).xy - 0.5 * vec2(right - left, top - bottom);
  outColor = vec4(velocity, 0.0, 1.0);`),

  advect: kernel(`
  vec2 from = vUv - uDt * texture(uA, vUv).xy * uTexel;
  outColor = texture(uB, from) / (1.0 + uDissipation * uDt);`),
};

/** Draws the dye over the background, lit from its gradient if wanted. */
export const WEBGL2_DISPLAY_SHADER = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uDye;
uniform vec2 uDyeTexel;
uniform vec3 uBackground;
uniform float uBrightness;
uniform float uShading;
float lum(vec2 offset) { return length(texture(uDye, vUv + offset * uDyeTexel).rgb); }
void main() {
  vec3 color = texture(uDye, vUv).rgb;
  if (uShading > 0.5) {
    float dx = lum(vec2(1.0, 0.0)) - lum(vec2(-1.0, 0.0));
    float dy = lum(vec2(0.0, 1.0)) - lum(vec2(0.0, -1.0));
    vec3 normal = normalize(vec3(dx, dy, length(uDyeTexel)));
    color *= clamp(normal.z + 0.7, 0.7, 1.0);
  }
  color *= uBrightness;
  float cover = clamp(max(color.r, max(color.g, color.b)), 0.0, 1.0);
  outColor = vec4(clamp(color + uBackground * (1.0 - cover), 0.0, 1.0), 1.0);
}
`;
