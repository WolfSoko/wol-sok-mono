import { clamp, type WeaponId } from '@wolsok/feat-shared-bacteria-engine';

/**
 * The marks both painters draw over the arena: the shapes the weapons'
 * effects and the fronts are made of, laid out once per frame, which the
 * WebGL and the canvas arena only turn into draw calls - so they look
 * alike.
 */

/** A colour's red, green and blue, 0 to 255. */
export type Color = [number, number, number];

/** Half the angle between a chevron mark's arms, in radians. */
export const CHEVRON_SPREAD = 0.7;

/** What a mark is drawn as. */
export type MarkKind =
  | 'glow'
  | 'ellipse'
  | 'ring'
  | 'hex'
  | 'field'
  | 'chevron'
  | 'surge';

/**
 * One shape drawn over the arena - of a weapon's effect (`WeaponFx`) or of
 * a front (`FrontFx`) - in arena cells.
 */
export interface Mark {
  kind: MarkKind;
  /** The centre - of a chevron, its tip. */
  x: number;
  y: number;
  /**
   * glow, ring, hex, field: the radius. ellipse: half its length, along
   * `angle`. chevron: the length of each arm.
   */
  radius: number;
  /**
   * ellipse: half its width. ring and hex: the line width - 0 fills a hex.
   * chevron: half the width of its arms.
   */
  size: number;
  /** Radians the shape is turned by. */
  angle: number;
  color: Color;
  /**
   * ellipse and chevron: the colour at its tip. field: the second colour of
   * its pattern.
   */
  color2: Color;
  /** 0 to 1. */
  alpha: number;
  /** field: whose pattern it is. */
  weapon: WeaponId;
  /** field: how far it has spread or unfurled, 0 to 1. */
  growth: number;
  /** field: the clock its pattern churns with, in seconds. */
  timeSec: number;
}

/**
 * The marks of one layer, reused from frame to frame: a frame with the
 * same number of marks allocates nothing.
 */
export class MarkLayer {
  private readonly marks: Mark[] = [];
  public count = 0;

  public clear(): void {
    this.count = 0;
  }

  public at(index: number): Mark {
    return this.marks[index];
  }

  /** A mark with its colours and nothing turned - the caller sets the rest. */
  public add(
    kind: MarkKind,
    x: number,
    y: number,
    radius: number,
    color: readonly number[],
    alpha: number
  ): Mark {
    let mark = this.marks[this.count];
    if (mark === undefined) {
      mark = {
        kind,
        x,
        y,
        radius,
        size: 0,
        angle: 0,
        color: [0, 0, 0],
        color2: [0, 0, 0],
        alpha,
        weapon: 'toxin-bomb',
        growth: 1,
        timeSec: 0,
      };
      this.marks.push(mark);
    }
    this.count++;
    mark.kind = kind;
    mark.x = x;
    mark.y = y;
    mark.radius = radius;
    mark.size = 0;
    mark.angle = 0;
    copyColor(mark.color, color);
    copyColor(mark.color2, color);
    mark.alpha = clamp(alpha, 0, 1);
    mark.growth = 1;
    mark.timeSec = 0;
    return mark;
  }

  /** The marks of a kind, for the specs. */
  public ofKind(kind: MarkKind): Mark[] {
    return this.marks.slice(0, this.count).filter((mark) => mark.kind === kind);
  }
}

/** Copies a colour's red, green and blue into a mark's. */
export function copyColor(into: Color, from: readonly number[]): void {
  into[0] = from[0];
  into[1] = from[1];
  into[2] = from[2];
}

/** True when both colours have the same red, green and blue. */
export function sameRgb(a: readonly number[], b: readonly number[]): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}
