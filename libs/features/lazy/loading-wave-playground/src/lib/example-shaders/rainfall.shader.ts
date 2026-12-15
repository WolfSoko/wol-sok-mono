import { LoadingWaveShader } from '@wolsok/loading-wave';

/**
 * Rain: slanted streaks in lanes, each lane at its own pace. Ahead of the
 * front they hang still and faint; behind it the rain falls, the streaks
 * brighten and their heads catch the accent.
 */
export const rainfallShader: LoadingWaveShader = {
  fragment: `
const float SLANT = 0.2;
const float LANE_SPACINGS = 0.8;
const float STREAK_WIDTH_SPACINGS = 0.1;
const float FALL_SPACINGS_PER_SECOND = 14.0;
const float STILL_ALPHA = 0.18;
const float FALL_ALPHA = 0.8;
const float HEAD_ALPHA = 0.5;

/* the time the rain falls by: still while the wave rests */
float motionTime() {
  return ws_wave > 0.0 ? ws_time : 0.0;
}

/*
 * The streak at point once the rain fell for time: its coverage and how far
 * along it point lies, 0 at its tail to 1 at its head.
 */
vec2 streak(vec2 point, float time) {
  float laneWidth = LANE_SPACINGS * ws_spacing;
  float slanted = point.x + SLANT * point.y;
  float lane = floor(slanted / laneWidth);
  float across = abs(slanted - (lane + 0.5) * laneWidth) / sqrt(1.0 + SLANT * SLANT);
  vec2 seed = ws_hash2(vec2(lane, 31.0));
  float period = ws_spacing * (5.0 + 6.0 * seed.x);
  float streakLength = period * (0.25 + 0.2 * seed.y);
  float speed = FALL_SPACINGS_PER_SECOND * ws_spacing * (0.7 + 0.6 * seed.y);
  float along = mod(point.y - time * speed + seed.x * period, period) / streakLength;
  float coverage = along < 1.0
    ? ws_band(across, STREAK_WIDTH_SPACINGS * ws_spacing + ws_pixel)
    : 0.0;
  return vec2(coverage, along < 1.0 ? along : 0.0);
}

vec4 wsShade(vec2 point) {
  float lit = ws_waveIntensity(point);
  vec2 still = streak(point, 0.0);
  vec2 falling = streak(point, motionTime());
  vec4 ink = ws_ink(lit);
  float stillAlpha = still.x * still.y * STILL_ALPHA * (1.0 - lit) * ws_color.a;
  float fallAlpha = falling.x * falling.y * FALL_ALPHA * lit * ink.a;
  float headAlpha = falling.x * pow(falling.y, 6.0) * HEAD_ALPHA * lit * ws_accent.a;
  float alpha = stillAlpha + fallAlpha + headAlpha;
  vec3 color = ws_color.rgb * stillAlpha + ink.rgb * fallAlpha + ws_accent.rgb * headAlpha;
  return alpha <= 0.0 ? vec4(0.0) : vec4(color / alpha, min(alpha, 1.0));
}
`,
};
