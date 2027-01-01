import { normalize, Vec3 } from './vec3';

const SNORM = 32767;
const LOW_HALF = 0xffff;

const signOf = (value: number): number => (value < 0 ? -1 : 1);
const toSnorm = (value: number): number =>
  Math.round(Math.min(1, Math.max(-1, value)) * SNORM) & LOW_HALF;
const fromSnorm = (bits: number): number =>
  Math.max(-1, ((bits << 16) >> 16) / SNORM);

/** A direction in 32 bits (octahedral, as WGSL's `unpack2x16snorm` reads it). */
export function packNormal(normal: Vec3): number {
  const sum =
    Math.abs(normal[0]) + Math.abs(normal[1]) + Math.abs(normal[2]) || 1;
  let x = normal[0] / sum;
  let y = normal[1] / sum;
  if (normal[2] < 0) {
    [x, y] = [(1 - Math.abs(y)) * signOf(x), (1 - Math.abs(x)) * signOf(y)];
  }
  return (toSnorm(x) | (toSnorm(y) << 16)) >>> 0;
}

export function unpackNormal(packed: number): Vec3 {
  const x = fromSnorm(packed & LOW_HALF);
  const y = fromSnorm(packed >>> 16);
  const z = 1 - Math.abs(x) - Math.abs(y);
  return normalize(
    z < 0
      ? [(1 - Math.abs(y)) * signOf(x), (1 - Math.abs(x)) * signOf(y), z]
      : [x, y, z]
  );
}
