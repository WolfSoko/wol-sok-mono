import type { GlErrorCount } from '../gl/gl-diagnostics';
import type { GpuTimer } from '../gl/gpu-timer';
import type { DishAmbience } from './ambience';
import {
  type ActiveEffect,
  type BlockCounts,
  DynamicWall,
  GameBalance,
  Nutrient,
  type PlayerColorArray,
  Rect,
  type WeaponFire,
  Zone,
} from '@wolsok/feat-shared-bacteria-engine';
import { ArenaTheme } from './arena-theme';
import type { FrontLook } from './front-fx';
import type { PaintedColony } from './colony-renderer';

export type { PaintedColony } from './colony-renderer';

/**
 * What an arena view is laid out for. Another layout gets a fresh canvas -
 * and with it a painter and a rendering context of its own.
 */
export interface ArenaLayout {
  /** The arena in cells. */
  width: number;
  height: number;
  /** Canvas pixels per arena cell, with all of the arena in view. */
  scale: number;
  /** Pixels per cell of the layers painted once, such as the zones. */
  detail: number;
  /** Arena cells per base cell - the crosshairs are as big on every grid. */
  unit: number;
  /**
   * Paint with WebGL2 even where the browser renders it on the CPU - for a
   * war that runs in the painter's context. Without it such a device gets
   * the Canvas 2D painter, which draws two to three times as fast there.
   */
  softwareWebGl: boolean;
}

/**
 * What a canvas is rendered for: layouts with the same key share the
 * canvas and its painter.
 */
export function layoutKey(layout: ArenaLayout): string {
  const { width, height, scale, detail, unit, softwareWebGl } = layout;
  const webGl = softwareWebGl ? ':software-webgl' : '';
  return `${width}x${height}@${scale}:${detail}:${unit}${webGl}`;
}

/** A player's crosshair as it is drawn. */
export interface CursorShape {
  x: number;
  y: number;
  /** The player's colour, RGBA with the alpha from 0 to 255. */
  color: Readonly<PlayerColorArray>;
  /** How much of a running boost is left, 0 to 1 - null without a boost. */
  boostLeft: number | null;
}

/** Where the block counts of a frame come from - a simulation. */
export interface BlockSource {
  /** The bacteria of each colony per block, null before the first report. */
  blockCounts(): BlockCounts | null;
}

/** Everything one frame of the arena shows, in arena cells. */
export interface ArenaFrame {
  /** Paint the floor fully instead of fading the last frame into a trail. */
  clear: boolean;
  /** Seconds since the last frame - moves the drifting specks. */
  deltaTimeSec: number;
  /** Seconds of animation - the jam wobble and the boost shimmer. */
  timeSec: number;
  /**
   * The part of the arena the canvas shows, in cells - all of it, but on a
   * map bigger than the base arena, where the camera picks it.
   */
  view: Rect;
  walls: readonly Rect[];
  dynamicWalls: readonly DynamicWall[];
  colonies: readonly PaintedColony[];
  /** Leave out what flickers - the player asked their system for less motion. */
  reducedMotion: boolean;
  nutrients: readonly Nutrient[];
  balance: GameBalance;
  cursors: readonly CursorShape[];
  /** The weapons fired since the last frame - each bursts out now. */
  weaponFires: readonly WeaponFire[];
  /** The weapons' effects acting on the war now. */
  weaponEffects: readonly ActiveEffect[];
  /** Each seat's colony colour, RGBA - whose effect is whose. */
  seatColors: ReadonlyMap<number, readonly number[]>;
  /** How many particles the weapons' effects may fly at once. */
  particleBudget: number;
  /**
   * Where the colonies are, coarsely - what the fronts read who is winning
   * from (`FrontFx`), at most ten times a second: the simulation itself,
   * whose counts the CPU simulation makes only when asked. Absent where no
   * fronts are drawn.
   */
  blockSource?: BlockSource | null;
  /** How the fronts are drawn - the player's setting, `glow` without. */
  frontLook?: FrontLook;
  /**
   * True where the war jumped instead of playing on - a replay seeking or
   * starting over: the fronts start over too.
   */
  warJumped?: boolean;
  /**
   * The dish's bubbles, mist and depth, for a painter that draws them with
   * the arena ({@link ArenaPainter.paintsAmbience}) - null or absent where
   * they are off.
   */
  ambience?: DishAmbience | null;
}

/**
 * Draws the arena onto its canvas. There are two: one on the GPU through
 * WebGL2, and the Canvas 2D one for browsers without it - or with it on the
 * CPU only.
 */
export interface ArenaPainter {
  readonly kind: 'webgl' | 'canvas';
  /**
   * True for a painter that draws the frame's ambience itself, over the
   * arena - the WebGL one. For any other, the stage lays it on a canvas of
   * its own.
   */
  readonly paintsAmbience?: boolean;
  /**
   * Builds the frames with that fraction of the canvas's width and height,
   * scaled up onto it - fewer pixels for a device too slow for every one.
   * Absent where a painter has every pixel to paint.
   */
  setRenderScale?(scale: number): void;
  /**
   * Lays another level's floor: its look, and its zones painted into it -
   * they never move, so they are not drawn again every frame.
   */
  setFloor(theme: ArenaTheme, zones: readonly Zone[]): void;
  paint(frame: ArenaFrame): void;
  /**
   * Puts the last painted frame on the canvas again. A WebGL canvas lets go
   * of it once the browser has shown it - a snapshot of the canvas taken
   * right after this call, in the same task, sees the arena.
   */
  showLastFrame(): void;
  /**
   * Times the GPU's work for the HUD's breakdown of a frame - made on the
   * first call; null where the painter has no GPU or it cannot be timed.
   */
  gpuTimer?(): GpuTimer | null;
  /**
   * Turns on the `?gldebug` diagnostic for the painter's context: from now
   * on every pass is checked for GL errors, which stalls the GPU. Absent
   * where the painter has no GL context.
   */
  diagnose?(): PainterDiagnostics;
  /** Lets go of what the painter holds on the canvas - it is done drawing. */
  dispose(): void;
}

/** What the `?gldebug` diagnostic reads of a GL painter. */
export interface PainterDiagnostics {
  /** The GPU and driver, as unmasked as the browser tells. */
  readonly renderer: string;
  /** The GL errors since the diagnostic was turned on, by pass. */
  errors(): GlErrorCount[];
  /** The painter's layers as they are now - see {@link CapturedLayer}. */
  captureLayers(): CapturedLayer[];
  /** Turns the diagnostic off: the passes are no longer checked for errors. */
  stop(): void;
}

/** A layer read back from the GPU: RGBA bytes, the top row first. */
export interface CapturedLayer {
  label: string;
  width: number;
  height: number;
  pixels: Uint8Array;
}

/**
 * The two bars of a crosshair, in arena cells, `unit` cells per base cell so
 * it is as big on every grid.
 */
export function crosshairBars(cursor: CursorShape, unit: number): [Rect, Rect] {
  return [
    {
      x: cursor.x - 6 * unit,
      y: cursor.y - 0.5 * unit,
      width: 13 * unit,
      height: 2 * unit,
    },
    {
      x: cursor.x - 0.5 * unit,
      y: cursor.y - 6 * unit,
      width: 2 * unit,
      height: 13 * unit,
    },
  ];
}

/** The ring around a boosted crosshair, in arena cells. */
export interface BoostRing {
  radius: number;
  lineWidth: number;
}

/** The boost ring's radius at a fresh boost, in base cells. */
const BOOST_RING_RADIUS = 9;
/** How far the ring widens as the boost runs out, in base cells. */
const BOOST_RING_GROWTH = 4;
/** The boost ring's line width, in base cells. */
const BOOST_RING_LINE_WIDTH = 1.5;

/**
 * The ring around a boosted crosshair, `unit` cells per base cell so it is as
 * big on every grid - it widens as the boost runs out. Null without a running
 * boost.
 */
export function boostRing(cursor: CursorShape, unit: number): BoostRing | null {
  if (cursor.boostLeft == null) {
    return null;
  }
  return {
    radius:
      (BOOST_RING_RADIUS + BOOST_RING_GROWTH * (1 - cursor.boostLeft)) * unit,
    lineWidth: BOOST_RING_LINE_WIDTH * unit,
  };
}
