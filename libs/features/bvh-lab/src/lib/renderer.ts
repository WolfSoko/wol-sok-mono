import { HitImage } from './hits';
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

/** Traces and draws on one canvas. */
export interface SceneRenderer {
  readonly kind: RendererKind;
  /** the most pixels worth tracing for a full frame */
  readonly pixelBudget: number;
  setMesh(mesh: Mesh): void;
  setTree(tree: BvhTree): void;
  setLabels(labels: Uint32Array<ArrayBuffer>): void;
  /** null when it was cancelled */
  trace(request: FrameRequest): Promise<TracedFrame | null>;
  draw(look: Look): void;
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

/** Rows per part, so that a part takes about `TARGET_MS`. */
export class PartSize {
  private static readonly TARGET_MS = 40;
  private static readonly MOST_GROWTH = 4;

  public constructor(private rowCount: number) {}

  public get rows(): number {
    return this.rowCount;
  }

  /** Learns from a part of `rows` rows that took `ms`. */
  public adjust(rows: number, ms: number): void {
    const wanted = (rows * PartSize.TARGET_MS) / Math.max(ms, 1);
    this.rowCount = Math.max(
      1,
      Math.round(Math.min(wanted, rows * PartSize.MOST_GROWTH))
    );
  }
}
