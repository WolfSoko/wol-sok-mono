import { LoadingWaveShader } from '@wolsok/loading-wave';

/**
 * Fireflies on a summer night: a firefly in most cells of a loose grid,
 * each at its own spot. Ahead of the front they glow dimly in place; behind
 * it they light up, drift on small loops and pulse, haloed in the accent.
 */
export const firefliesShader: LoadingWaveShader = {
  fragment: `
const float CELL_SPACINGS = 2.0;
const float PRESENCE = 0.65;
// a halo reaches at most DRIFT + HALO_REACH cells from home, which sits 0.2
// cells inside its own: below 1.2, the 3 x 3 cells drawn hold every halo
const float DRIFT = 0.2;
const float HALO_REACH = 0.9;
const float HALO_ALPHA = 0.45;
const float REST_GLOW = 0.15;

/* the time the fireflies move by: still while the wave rests */
float motionTime() {
  return ws_wave > 0.0 ? ws_time : 0.0;
}

vec4 wsShade(vec2 point) {
  float time = motionTime();
  float size = CELL_SPACINGS * ws_spacing;
  vec2 cell = floor(point / size);
  vec3 color = vec3(0.0);
  float alpha = 0.0;
  for (int row = -1; row <= 1; row++) {
    for (int column = -1; column <= 1; column++) {
      vec2 neighbour = cell + vec2(float(column), float(row));
      vec2 seed = ws_hash2(neighbour);
      if (seed.x > PRESENCE) {
        continue;
      }
      vec2 home = (neighbour + 0.2 + 0.6 * ws_hash2(neighbour + 17.0)) * size;
      float lit = ws_waveIntensity(home);
      float phase = seed.y * WS_TAU;
      vec2 drift = DRIFT * size * lit
        * vec2(sin(0.9 * time + phase), sin(1.3 * time + 2.0 * phase));
      vec2 fly = home + drift;
      float pulse = mix(1.0, 0.55 + 0.45 * sin(3.0 * time + 3.0 * phase), lit);
      float away = length(point - fly);
      vec4 ink = ws_ink(lit);
      float core = ws_dotDisk(point, fly, 0.5 * ws_dotSize * (1.0 + lit))
        * ink.a * mix(REST_GLOW, 1.0, lit) * pulse;
      float sigma = 0.25 * size;
      float halo = HALO_ALPHA * lit * pulse * ws_accent.a
        * exp(-away * away / (2.0 * sigma * sigma))
        * (1.0 - smoothstep(0.7 * HALO_REACH * size, HALO_REACH * size, away));
      color += ink.rgb * core + ws_accent.rgb * halo;
      alpha += core + halo;
    }
  }
  return alpha <= 0.0 ? vec4(0.0) : vec4(color / alpha, min(alpha, 1.0));
}
`,
};
