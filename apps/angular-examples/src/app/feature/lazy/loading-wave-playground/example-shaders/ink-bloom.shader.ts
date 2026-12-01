import { LoadingWaveShader } from '@wolsok/loading-wave';

/**
 * Ink on wet paper: the wave soaks into the paper as pigment with a ragged
 * edge, pooling into a darker rim in the accent where it dries, with the
 * paper's grain showing through. At rest only a faint grain remains.
 */
export const inkBloomShader: LoadingWaveShader = {
  fragment: `
const float EDGE = 0.25;
const float FEATHER = 0.05;
const float RIM_WIDTH = 0.2;
const float INK_ALPHA = 0.55;
const float RIM_ALPHA = 0.35;
const float PAPER_ALPHA = 0.04;
const float BLOT_SPACINGS = 2.5;
const float CREEP = 0.05;

/* the time the wet edge creeps by: still while the wave rests */
float motionTime() {
  return ws_wave > 0.0 ? ws_time : 0.0;
}

/* smooth value noise, 0 to 1 */
float valueNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = ws_hash(cell);
  float b = ws_hash(cell + vec2(1.0, 0.0));
  float c = ws_hash(cell + vec2(0.0, 1.0));
  float d = ws_hash(cell + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

/* four octaves of value noise, about 0 to 1: the paper's fibres */
float fibres(vec2 p) {
  float sum = 0.0;
  float amplitude = 0.5;
  for (int octave = 0; octave < 4; octave++) {
    sum += amplitude * valueNoise(p);
    p *= 2.03;
    amplitude *= 0.5;
  }
  return sum / 0.9375;
}

vec4 wsShade(vec2 point) {
  float lit = ws_waveIntensity(point);
  vec2 blot = point / (BLOT_SPACINGS * ws_spacing) + vec2(0.0, CREEP * motionTime());
  float soak = lit * (0.75 + 0.5 * fibres(blot));
  float ink = smoothstep(EDGE, EDGE + FEATHER, soak);
  float rim = ink * (1.0 - smoothstep(EDGE, EDGE + RIM_WIDTH, soak));
  float grain = 0.85 + 0.15 * ws_hash(floor(point / max(ws_pixel, 0.5)));
  vec4 pigment = ws_ink(lit);
  float inkAlpha = ink * INK_ALPHA * grain * pigment.a;
  float rimAlpha = rim * RIM_ALPHA * ws_accent.a;
  float paperAlpha = PAPER_ALPHA * (grain - 0.85) / 0.15 * ws_color.a;
  float alpha = inkAlpha + rimAlpha + paperAlpha;
  vec3 color = pigment.rgb * inkAlpha + ws_accent.rgb * rimAlpha + ws_color.rgb * paperAlpha;
  return alpha <= 0.0 ? vec4(0.0) : vec4(color / alpha, min(alpha, 1.0));
}
`,
};
