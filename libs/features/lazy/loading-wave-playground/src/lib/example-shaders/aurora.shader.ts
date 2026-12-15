import { LoadingWaveShader } from '@wolsok/loading-wave';

/**
 * Northern lights: three curtains of light hang from the top, each made of
 * vertical rays and brightest at its lower hem. Ahead of the front they
 * rest as a faint, still veil; behind it they light up, sway and shimmer,
 * the hem in the dots' colour and the rays above fading into the accent.
 */
export const auroraShader: LoadingWaveShader = {
  fragment: `
const float CURTAINS = 3.0;
const float VEIL_ALPHA = 0.1;
const float LIT_ALPHA = 0.7;
const float RAY_SHARPNESS = 4.0;
const float SHIMMER = 0.25;

/* the time the curtains move by: still while the wave rests */
float motionTime() {
  return ws_wave > 0.0 ? ws_time : 0.0;
}

/* one curtain's light at point, 0 to 1: rays along x, brightest at the hem */
float curtain(vec2 point, float index, float time, float lit) {
  float seed = ws_hash(vec2(index, 7.0));
  float x = point.x / (ws_spacing * (3.0 + 2.0 * seed));
  float sway = lit * (0.8 * sin(0.7 * x + time * (0.6 + 0.3 * seed))
    + 0.4 * sin(1.9 * x - 1.1 * time));
  float hem = ws_size.y * (0.45 + 0.12 * index + 0.08 * sin(0.5 * x + 6.0 * seed + sway));
  // max(): a sine a hair below -1 would give pow() a negative base, NaN on a GPU
  float rays = pow(max(0.5 + 0.5 * sin(3.0 * x + 2.0 * sway + seed * WS_TAU), 0.0), RAY_SHARPNESS);
  float above = hem - point.y;
  float soft = 0.04 * ws_size.y + ws_spacing;
  float hang = above >= 0.0
    ? exp(-above / (0.35 * ws_size.y))
    : exp(-above * above / (2.0 * soft * soft));
  return hang * (0.35 + 0.65 * rays);
}

vec4 wsShade(vec2 point) {
  float time = motionTime();
  float lit = ws_waveIntensity(point);
  float light = 0.0;
  for (float index = 0.0; index < CURTAINS; index += 1.0) {
    light += 0.6 * curtain(point, index, time, lit);
  }
  float shimmer = 1.0 + SHIMMER * lit * sin(2.3 * point.x / ws_spacing + 5.0 * time);
  // the hem in the dots' colour, the rays above in the accent
  float height = clamp(point.y / max(ws_size.y, 1.0), 0.0, 1.0);
  vec4 ink = ws_ink(lit);
  vec4 tint = mix(ws_accent, ink, height);
  float alpha = clamp(light * shimmer * mix(VEIL_ALPHA, LIT_ALPHA, lit), 0.0, 1.0) * tint.a;
  return alpha <= 0.0 ? vec4(0.0) : vec4(tint.rgb, alpha);
}
`,
};
