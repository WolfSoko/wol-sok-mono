import { clamp } from '@wolsok/feat-shared-bacteria-engine';

export function easeOut(t: number): number {
  const left = 1 - clamp(t, 0, 1);
  return 1 - left * left * left;
}

export function easeIn(t: number): number {
  const k = clamp(t, 0, 1);
  return k * k * k;
}

/** Up and down again over a life: 0 at either end, 1 in the middle. */
export function bell(t: number): number {
  return Math.sin(Math.PI * clamp(t, 0, 1));
}
