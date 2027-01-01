import { pixelDirection } from './camera';
import { HitImage } from './hits';
import {
  FrameRequest,
  FrameSize,
  SceneRenderer,
  TracedFrame,
} from './renderer';
import { Mesh } from './scene/mesh-builder';
import { Look, ShadedScene, shadePixel } from './shade';
import { BvhTree } from './wasm/tinybvh';
import { WorkerClient } from './worker/worker-client';

const OPAQUE = 255;

/** Traces in the worker with WebAssembly and draws on a 2D canvas. */
export class CpuRenderer implements SceneRenderer {
  public readonly kind = 'cpu';
  /** 480 × 270 */
  public readonly pixelBudget = 129_600;

  private readonly context: CanvasRenderingContext2D;
  private mesh: Mesh | null = null;
  private slots = new Uint32Array();
  private labels = new Uint32Array();
  private image: HitImage | null = null;
  private camera = new Float32Array();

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
    this.image = null;
  }

  public setTree(tree: BvhTree): void {
    this.slots = tree.slots;
    this.labels = new Uint32Array();
    // hits name slots of the tree they were traced with
    this.image = null;
  }

  public setLabels(labels: Uint32Array<ArrayBuffer>): void {
    this.labels = labels;
  }

  public async trace(request: FrameRequest): Promise<TracedFrame | null> {
    const { width, height, camera } = request;
    const image = new HitImage(width, height);
    this.image = image;
    this.camera = camera;
    const task = this.worker.run(
      { kind: 'trace', camera, width, height },
      (firstRow, rows) => {
        if (request.cancelled()) {
          task.cancel();
          return;
        }
        image.setRows(firstRow, rows);
        request.progress();
      }
    );
    const traceMs = await task.result;
    return request.cancelled() ? null : { image, traceMs };
  }

  public draw(look: Look): void {
    const { image, mesh, slots, labels } = this;
    if (!image || !mesh) {
      return;
    }
    this.fitCanvas(image);
    const pixels = this.context.createImageData(image.width, image.height);
    paint(pixels.data, image, this.camera, { mesh, slots, labels }, look);
    this.context.putImageData(pixels, 0, 0);
  }

  public destroy(): void {
    this.mesh = null;
    this.image = null;
  }

  private fitCanvas({ width, height }: FrameSize): void {
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }
}

/** Shades every pixel of `image` into `out`, four bytes each. */
export function paint(
  out: Uint8ClampedArray,
  image: HitImage,
  camera: Float32Array,
  scene: ShadedScene,
  look: Look
): void {
  const { width, height } = image;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x;
      const view = pixelDirection(camera, x, y, width, height);
      const color = shadePixel(image.at(pixel), camera, view, scene, look);
      out[pixel * 4] = color[0] * OPAQUE;
      out[pixel * 4 + 1] = color[1] * OPAQUE;
      out[pixel * 4 + 2] = color[2] * OPAQUE;
      out[pixel * 4 + 3] = OPAQUE;
    }
  }
}
