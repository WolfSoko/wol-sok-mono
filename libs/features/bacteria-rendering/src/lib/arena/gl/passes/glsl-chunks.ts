/**
 * The GLSL several of the arena's passes share. All passes draw in arena
 * cells: `p` in their shaders is a position in cells with the origin at the
 * top left, the same coordinates the simulation uses. The canvas shows
 * `uView` of the arena - x, y, width and height in cells - all of it on a
 * base map.
 */

/** The arena position under a fragment of a full screen pass. */
export const ARENA_POSITION = `
uniform vec4 uView;
vec2 arenaPosition(vec2 ndc) {
  return uView.xy + vec2(ndc.x + 1.0, 1.0 - ndc.y) * 0.5 * uView.zw;
}`;

/** A cheap integer hash, for sparkles that look random - and as 0 to 1. */
export const HASH = `
uint hash(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  return v.x;
}

float hash01(uvec3 v) {
  return float(hash(v)) / 4294967295.0;
}`;

/** Value noise and its fractal sum, from the hash above. */
export const NOISE = `
float hash21(vec2 c) {
  return float(hash(uvec3(uvec2(ivec2(floor(c)) + 8192), 29u))) / 4294967295.0;
}
float valueNoise(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float fbm(vec2 x) {
  float sum = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 3; i++) {
    sum += amplitude * valueNoise(x);
    x = x * 2.03 + 17.1;
    amplitude *= 0.5;
  }
  return sum / 0.875;
}`;

/**
 * A honeycomb: hexCell gives the position in the hexagon a point lies in
 * (xy, its centre at 0) and that hexagon's id (zw); hexEdge is 0.5 on the
 * border of a hexagon of width 1 and 0 at its centre.
 */
export const HEX = `
vec4 hexCell(vec2 uv) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 ids = floor(vec4(uv, uv - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(uv - ids.xy * s, uv - (ids.zw + 0.5) * s);
  return dot(h.xy, h.xy) < dot(h.zw, h.zw)
    ? vec4(h.xy, ids.xy)
    : vec4(h.zw, ids.zw + 0.5);
}
float hexEdge(vec2 p) {
  p = abs(p);
  return max(dot(p, vec2(0.5, 0.8660254)), p.x);
}`;
