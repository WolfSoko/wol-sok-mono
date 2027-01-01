import { Vec3 } from './scene/vec3';

/** Dark to bright, evenly readable also without colour vision (magma). */
export const HEATMAP_STOPS: readonly Vec3[] = [
  [0.001, 0, 0.014],
  [0.232, 0.06, 0.438],
  [0.55, 0.161, 0.506],
  [0.872, 0.288, 0.409],
  [0.997, 0.624, 0.427],
  [0.987, 0.991, 0.75],
];

/** The colour of `value`, 0–1; beyond the ends it stays at them. */
export function heatmapColor(value: number): Vec3 {
  const last = HEATMAP_STOPS.length - 1;
  const position = Math.min(1, Math.max(0, value)) * last;
  const index = Math.min(last - 1, Math.floor(position));
  const part = position - index;
  const [from, to] = [HEATMAP_STOPS[index], HEATMAP_STOPS[index + 1]];
  return [
    from[0] + (to[0] - from[0]) * part,
    from[1] + (to[1] - from[1]) * part,
    from[2] + (to[2] - from[2]) * part,
  ];
}

/** The heatmap as a CSS gradient, for the legend. */
export function heatmapGradient(): string {
  const stops = HEATMAP_STOPS.map(
    (color) => `rgb(${color.map((part) => Math.round(part * 255)).join(' ')})`
  );
  return `linear-gradient(to right, ${stops.join(', ')})`;
}
