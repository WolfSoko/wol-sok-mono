import { SideId } from './builders';
import { pixelDirection } from './camera';
import { HitImage } from './hits';
import { LitImage } from './light/lit-image';
import {
  FrameRequest,
  FrameSize,
  LightRequest,
  LitPass,
  SceneRenderer,
  TracedFrame,
} from './renderer';
import { Mesh } from './scene/mesh-builder';
import { Look, ShadedScene, shadePixel } from './shade';
import { BvhTree } from './wasm/tinybvh';
import { WorkerClient } from './worker/worker-client';

const OPAQUE = 255;

interface CpuSide {
  readonly slots: Uint32Array;
  labels: Uint32Array;
  image: HitImage | null;
  lit: LitImage | null;
  camera: Float32Array;
}

/** Traces in the worker with WebAssembly and draws on a 2D canvas. */
export class CpuRenderer implements SceneRenderer {
  public readonly kind = 'cpu';
  /** 480 × 270 */
  public readonly pixelBudget = 129_600;

  private readonly context: CanvasRenderingContext2D;
  private mesh: Mesh | null = null;
  private readonly sides: Record<SideId, CpuSide | null> = { a: null, b: null };

  public constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly worker: WorkerClient
  ) {
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('This browser has no 2D canvas.');
    }
    this.context = context;
  }

  public setMesh(mesh: Mesh): void {
    this.mesh = mesh;
    this.sides.a = null;
    this.sides.b = null;
  }

  public async setTree(side: SideId, tree: BvhTree): Promise<void> {
    // without an image: hits name slots of the tree they were traced with
    this.sides[side] = {
      slots: tree.slots,
      labels: new Uint32Array(),
      image: null,
      lit: null,
      camera: new Float32Array(),
    };
  }

  public clearSide(side: SideId): void {
    this.sides[side] = null;
  }

  public async setLabels(
    side: SideId,
    labels: Uint32Array<ArrayBuffer>
  ): Promise<void> {
    const shown = this.sides[side];
    if (shown) {
      shown.labels = labels;
    }
  }

  public async trace(
    side: SideId,
    request: FrameRequest
  ): Promise<TracedFrame | null> {
    const shown = this.sides[side];
    if (!shown) {
      throw new Error('There is no tree to trace.');
    }
    const { width, height, camera } = request;
    const image = new HitImage(width, height);
    shown.image = image;
    shown.camera = camera;
    const task = this.worker.run(
      { kind: 'trace', side, camera, width, height },
      (firstRow, rows) => {
        if (request.cancelled()) {
          task.cancel();
          return;
        }
        image.setRows(firstRow, new Uint32Array(rows));
        request.progress();
      }
    );
    const traceMs = await task.result;
    return request.cancelled() ? null : { image, traceMs };
  }

  public async light(
    side: SideId,
    request: LightRequest
  ): Promise<LitPass | null> {
    const shown = this.sides[side];
    if (!shown) {
      throw new Error('There is no tree to light.');
    }
    const { width, height, camera, light } = request;
    const image =
      (request.first ? null : shown.lit) ?? new LitImage(width, height);
    const task = this.worker.run(
      { kind: 'light', side, camera, light, width, height },
      (firstRow, rows) => {
        if (request.cancelled()) {
          task.cancel();
          return;
        }
        image.addRows(firstRow, new Float32Array(rows));
      }
    );
    image.traceMs = (image.traceMs ?? 0) + (await task.result);
    if (request.cancelled()) {
      return null;
    }
    shown.lit = image;
    return { stats: request.readBack ? image.stats() : null };
  }

  public draw(look: Look, divider: number | null): void {
    const { a, b } = this.sides;
    if (!this.mesh || !a?.image) {
      return;
    }
    const { width, height } = a.image;
    this.fitCanvas(a.image);
    const edge = divider === null ? width : Math.round(divider * width);
    this.paintColumns(a, look, 0, edge);
    if (b?.image && edge < width) {
      // while one side is a preview, B is scaled to A's pixels
      this.paintColumns(b, look, edge, width);
    } else {
      this.context.clearRect(edge, 0, width - edge, height);
    }
  }

  public destroy(): void {
    this.mesh = null;
    this.sides.a = null;
    this.sides.b = null;
  }

  private paintColumns(
    { image, lit, camera, slots, labels }: CpuSide,
    look: Look,
    from: number,
    to: number
  ): void {
    if (!image || !this.mesh || to <= from) {
      return;
    }
    const pixels = this.context.createImageData(to - from, this.canvas.height);
    const scene = { mesh: this.mesh, slots, labels };
    paint(pixels.data, image, camera, scene, look, {
      from,
      to,
      width: this.canvas.width,
      height: this.canvas.height,
      lit: look.full ? lit : null,
    });
    this.context.putImageData(pixels, from, 0);
  }

  private fitCanvas({ width, height }: FrameSize): void {
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }
}

/** The columns of the canvas to paint, in canvas pixels. */
export interface PaintedColumns extends FrameSize {
  readonly from: number;
  readonly to: number;
  /** the full light, where it is to be shown */
  readonly lit?: LitImage | null;
}

/** Shades columns of the canvas from `image` into `out`, four bytes each. */
export function paint(
  out: Uint8ClampedArray,
  image: HitImage,
  camera: Float32Array,
  scene: ShadedScene,
  look: Look,
  columns: PaintedColumns
): void {
  const { from, to, width, height, lit } = columns;
  let byte = 0;
  for (let row = 0; row < height; row++) {
    const y = Math.floor((row * image.height) / height);
    const litRow = lit ? Math.floor((row * lit.height) / height) : 0;
    for (let column = from; column < to; column++) {
      const x = Math.floor((column * image.width) / width);
      const view = pixelDirection(camera, x, y, image.width, image.height);
      const hit = image.at(y * image.width + x);
      const sample = lit
        ? lit.at(litRow * lit.width + Math.floor((column * lit.width) / width))
        : null;
      const color = shadePixel(hit, camera, view, scene, look, sample);
      out[byte++] = color[0] * OPAQUE;
      out[byte++] = color[1] * OPAQUE;
      out[byte++] = color[2] * OPAQUE;
      out[byte++] = OPAQUE;
    }
  }
}
