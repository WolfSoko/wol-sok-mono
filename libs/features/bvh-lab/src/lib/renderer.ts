import { SideId } from './builders';
import { HitImage } from './hits';
import { LightStats } from './light/lit-image';
import { Mesh } from './scene/mesh-builder';
import { Look } from './shade';
import { BvhTree } from './wasm/tinybvh';

export type RendererKind = 'webgpu' | 'cpu';

export interface FrameSize {
  readonly width: number;
  readonly height: number;
}

export interface FrameRequest extends FrameSize {
  /** `cameraFloats` for the frame's aspect ratio */
  readonly camera: Float32Array<ArrayBuffer>;
  /** whether the caller needs the hits, for numbers and the pointer */
  readonly readBack: boolean;
  /** asked between parts of the frame; true drops the rest */
  readonly cancelled: () => boolean;
  /** a part of the frame is there and can be drawn */
  readonly progress: () => void;
}

export interface TracedFrame {
  /** null where the request did not ask for it */
  readonly image: HitImage | null;
  /** time spent tracing, null where the device cannot tell */
  readonly traceMs: number | null;
}

/** One pass of the full light: a sample for every pixel. */
export interface LightRequest extends FrameSize {
  /** `cameraFloats` for the frame's aspect ratio */
  readonly camera: Float32Array<ArrayBuffer>;
  /** `lightFloats` of this pass */
  readonly light: Float32Array<ArrayBuffer>;
  /**
   * Starts a new picture, which replaces the last one once it is complete.
   * Otherwise the pass is added to what is there.
   */
  readonly first: boolean;
  /** whether the caller needs the numbers of all passes so far */
  readonly readBack: boolean;
  /**
   * asked before the first part and between parts, with everything ready;
   * true drops the rest of the pass
   */
  readonly cancelled: () => boolean;
}

export interface LitPass {
  /** null where the request did not ask for them */
  readonly stats: LightStats | null;
}

/** The device has no memory left for what it was asked to hold. */
export class NoRoomError extends Error {}

/**
 * Traces and draws on one canvas. Side A covers the canvas; side B, when
 * there is one, covers it from the divider on.
 */
export interface SceneRenderer {
  readonly kind: RendererKind;
  /** the most pixels worth tracing for a full frame */
  readonly pixelBudget: number;
  setMesh(mesh: Mesh): void;
  /** this and the next two reject with `NoRoomError` when memory runs out */
  setTree(side: SideId, tree: BvhTree): Promise<void>;
  setLabels(side: SideId, labels: Uint32Array<ArrayBuffer>): Promise<void>;
  /** null when it was cancelled */
  trace(side: SideId, request: FrameRequest): Promise<TracedFrame | null>;
  /** null when it was cancelled; rejects with `NoRoomError` as well */
  light(side: SideId, request: LightRequest): Promise<LitPass | null>;
  /** frees what the side holds */
  clearSide(side: SideId): void;
  /** `divider` is B's left edge, 0–1, or null without side B */
  draw(look: Look, divider: number | null): void;
  destroy(): void;
}

/** The largest size of that shape within `pixels`, at most `wanted`. */
export function fitSize(wanted: FrameSize, pixels: number): FrameSize {
  const factor = Math.min(
    1,
    Math.sqrt(pixels / (wanted.width * wanted.height))
  );
  return {
    width: Math.max(1, Math.round(wanted.width * factor)),
    height: Math.max(1, Math.round(wanted.height * factor)),
  };
}

/**
 * How much of a frame to trace at once, so that a part takes about
 * `TARGET_MS`. The next part can be far harder than the last (the harp after
 * the sky: about 36 times in the worst case measured), so parts stay short and
 * grow slowly; a GPU submission of two seconds would be cut off by the system.
 */
export class PartSize {
  private static readonly TARGET_MS = 16;
  private static readonly MOST_GROWTH = 2;

  /** counted in whatever the tracer divides a frame by: rows or pixels */
  public constructor(private current: number) {}

  public get amount(): number {
    return this.current;
  }

  /** Learns from a part of `amount` that took `ms`. */
  public adjust(amount: number, ms: number): void {
    const wanted = (amount * PartSize.TARGET_MS) / Math.max(ms, 1);
    this.current = Math.max(
      1,
      Math.round(Math.min(wanted, amount * PartSize.MOST_GROWTH))
    );
  }
}

/** A rectangle of a frame, in pixels. */
export interface Tile extends FrameSize {
  readonly x: number;
  readonly y: number;
}

/**
 * The part of `frame` to trace after `last`, about `pixels` large and made of
 * `block` × `block` squares: whole bands where that many fit, else a piece of
 * one band, so that the smallest part is one square whatever the width. Null
 * once the frame is complete.
 */
export function nextTile(
  frame: FrameSize,
  last: Tile | null,
  pixels: number,
  block: number
): Tile | null {
  const inBand = last !== null && last.x + last.width < frame.width;
  const x = inBand ? last.x + last.width : 0;
  const y = last === null ? 0 : inBand ? last.y : last.y + last.height;
  if (y >= frame.height) {
    return null;
  }
  const bands = Math.floor(pixels / (frame.width * block));
  if (!inBand && bands > 0) {
    const height = Math.min(frame.height - y, bands * block);
    return { x, y, width: frame.width, height };
  }
  const squares = Math.max(1, Math.floor(pixels / (block * block)));
  return {
    x,
    y,
    width: Math.min(frame.width - x, squares * block),
    height: Math.min(frame.height - y, block),
  };
}
