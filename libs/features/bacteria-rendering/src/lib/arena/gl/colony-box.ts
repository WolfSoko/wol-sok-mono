import type { CellBounds, Rect } from '@wolsok/feat-shared-bacteria-engine';
import type { CellBox } from './canvas-box';

/** The arena in cells. */
export interface ArenaSize {
  readonly width: number;
  readonly height: number;
}

/** A colony's cells grown by a margin, clamped to the arena. */
export function arenaBox(
  bounds: CellBounds,
  margin: number,
  arena: ArenaSize
): CellBox {
  return [
    Math.max(0, bounds.minX - margin),
    Math.max(0, bounds.minY - margin),
    Math.min(arena.width, bounds.maxX + 1 + margin),
    Math.min(arena.height, bounds.maxY + 1 + margin),
  ];
}

/** True when any of the colony's box, grown by the margin, is in view. */
export function inView(
  bounds: CellBounds,
  margin: number,
  arena: ArenaSize,
  view: Rect
): boolean {
  const [x0, y0, x1, y1] = arenaBox(bounds, margin, arena);
  const { x, y, width, height } = view;
  return x0 < x + width && x1 > x && y0 < y + height && y1 > y;
}

/**
 * The colony's box grown by a margin, cut to the view grown by the same
 * margin: a pass on the arena grid only has to cover what the passes
 * after it read of the cells in view. The margins grow from one pass to
 * the one before it, so each still covers what the next one reads.
 */
export function passBox(
  bounds: CellBounds,
  margin: number,
  arena: ArenaSize,
  view: Rect
): CellBox {
  const [x0, y0, x1, y1] = arenaBox(bounds, margin, arena);
  const { x, y, width, height } = view;
  const left = Math.max(x0, Math.floor(x) - margin);
  const top = Math.max(y0, Math.floor(y) - margin);
  return [
    left,
    top,
    Math.max(left, Math.min(x1, Math.ceil(x + width) + margin)),
    Math.max(top, Math.min(y1, Math.ceil(y + height) + margin)),
  ];
}
