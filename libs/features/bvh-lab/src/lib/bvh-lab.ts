import { cameraFloats, OrbitCamera } from './camera';
import { FrameStats, HitImage, PixelHit } from './hits';
import { fitSize, FrameSize, RendererKind, SceneRenderer } from './renderer';
import { LabSettings } from './settings';
import { WorkerClient, WorkerError } from './worker/worker-client';

export type LabStatus = 'loading' | 'building' | 'tracing' | 'ready' | 'failed';

/** The tree on show, in numbers. */
export interface TreeStats {
  readonly triangles: number;
  /** triangles listed in leaves; spatial splits list some twice */
  readonly slots: number;
  readonly nodes: number;
  readonly depth: number;
  readonly sahCost: number;
  readonly buildMs: number;
  /** nodes and slots as the tracers use them */
  readonly bytes: number;
}

export interface LabState {
  readonly status: LabStatus;
  readonly renderer: RendererKind | null;
  /** why the CPU took over from WebGPU */
  readonly fallback: string | null;
  readonly problem: string | null;
  readonly tree: TreeStats | null;
  readonly frame: FrameStats | null;
  /** primary and shadow rays; null where the GPU has no clock to ask */
  readonly raysPerSecond: number | null;
}

export type RendererFactory = (
  onLost: (error: Error) => void,
  worker: WorkerClient
) => Promise<SceneRenderer>;

export interface BvhLabOptions {
  readonly startWorker: () => WorkerClient;
  /** each call starts on a fresh canvas: one keeps its first kind of context */
  readonly renderers: Readonly<Record<RendererKind, RendererFactory>>;
  readonly settings: LabSettings;
  readonly camera: OrbitCamera;
  readonly onState: (state: LabState) => void;
}

/** How long the camera rests before a full frame replaces the previews. */
const REST_MS = 160;
/** A preview has this share of the full frame's pixels. */
const PREVIEW_SHARE = 1 / 4;

const START: LabState = {
  status: 'loading',
  renderer: null,
  fallback: null,
  problem: null,
  tree: null,
  frame: null,
  raysPerSecond: null,
};

/** What is on the canvas, each part named by the settings it came from. */
interface Done {
  renderer: string | null;
  scene: string | null;
  tree: string | null;
  labels: string | null;
  preview: string | null;
  frame: string | null;
  look: string | null;
}

const NOTHING_DONE: Done = {
  renderer: null,
  scene: null,
  tree: null,
  labels: null,
  preview: null,
  frame: null,
  look: null,
};

/**
 * Keeps the picture up to date with the settings and the camera. It does one
 * job at a time and then looks what is missing next, so of ten changes made
 * during a build only the last one costs anything.
 */
export class BvhLab {
  private worker: WorkerClient;
  private settings: LabSettings;
  private camera: OrbitCamera;
  private size: FrameSize = { width: 0, height: 0 };
  private state = START;
  private done: Done = { ...NOTHING_DONE };
  private renderer: SceneRenderer | null = null;
  private image: HitImage | null = null;
  private movedAt = -Infinity;
  private restTimer?: ReturnType<typeof setTimeout>;
  private working = false;
  private triangles = 0;
  private gpuProblem: string | null = null;
  private destroyed = false;

  public constructor(private readonly options: BvhLabOptions) {
    this.worker = options.startWorker();
    this.settings = options.settings;
    this.camera = options.camera;
  }

  public updateSettings(settings: LabSettings): void {
    if (settings.renderer !== this.settings.renderer) {
      // choosing again is how the visitor retries a GPU that gave up
      this.gpuProblem = null;
      this.show({ fallback: null });
    }
    this.settings = settings;
    this.wake();
  }

  public moveCamera(camera: OrbitCamera): void {
    this.camera = camera;
    this.movedAt = performance.now();
    clearTimeout(this.restTimer);
    this.restTimer = setTimeout(() => this.wake(), REST_MS);
    this.wake();
  }

  /** The stage's size in device pixels. */
  public resize(size: FrameSize): void {
    this.size = size;
    this.wake();
  }

  /** What the ray at that place found, both 0–1 from the top left. */
  public inspect(x: number, y: number): PixelHit | null {
    const { image } = this;
    if (!image || x < 0 || y < 0 || x >= 1 || y >= 1) {
      return null;
    }
    const row = Math.floor(y * image.height);
    return image.at(row * image.width + Math.floor(x * image.width));
  }

  /** Starts over after a failure, with a worker that has not seen it. */
  public restart(): void {
    this.worker.destroy();
    this.worker = this.options.startWorker();
    this.gpuProblem = null;
    this.done = { ...NOTHING_DONE };
    this.show({ ...START });
    this.wake();
  }

  public destroy(): void {
    this.destroyed = true;
    clearTimeout(this.restTimer);
    this.renderer?.destroy();
    this.worker.destroy();
  }

  private wake(): void {
    if (!this.working && !this.destroyed && this.state.status !== 'failed') {
      void this.work();
    }
  }

  private async work(): Promise<void> {
    this.working = true;
    try {
      for (let job = this.nextJob(); job; job = this.nextJob()) {
        await this.attempt(job);
      }
    } catch (error) {
      if (!this.destroyed) {
        this.show({
          status: 'failed',
          problem: error instanceof Error ? error.message : String(error),
        });
      }
    } finally {
      this.working = false;
    }
  }

  /**
   * A GPU can fail in the middle of any job, often before it reports itself
   * lost; the CPU takes over then too. The worker's errors are nobody's else.
   */
  private async attempt(job: () => Promise<void> | void): Promise<void> {
    try {
      await job();
    } catch (error) {
      if (this.renderer?.kind !== 'webgpu' || error instanceof WorkerError) {
        throw error;
      }
      this.giveUpGpu(error);
    }
  }

  /** The first thing that is missing, in the order things depend on it. */
  private nextJob(): (() => Promise<void> | void) | null {
    const { done, wanted } = this;
    if (this.destroyed || this.size.width === 0 || this.size.height === 0) {
      return null;
    }
    if (done.renderer !== wanted.renderer) {
      return () => this.startRenderer(wanted.renderer);
    }
    if (done.scene !== wanted.scene) {
      return () => this.loadScene(wanted.scene);
    }
    if (done.tree !== wanted.tree) {
      return () => this.buildTree(wanted.tree);
    }
    if (this.settings.layer === 'level' && done.labels !== wanted.labels) {
      return () => this.labelBoxes(wanted.labels);
    }
    if (done.frame !== wanted.frame) {
      if (done.preview !== wanted.frame) {
        return () => this.trace(wanted.frame, 'preview');
      }
      if (!this.moving) {
        return () => this.trace(wanted.frame, 'full');
      }
    }
    if (done.look !== wanted.look) {
      return () => this.draw();
    }
    return null;
  }

  private get moving(): boolean {
    return performance.now() - this.movedAt < REST_MS;
  }

  private get wanted(): Omit<Done, 'preview'> & {
    readonly renderer: RendererKind;
    readonly scene: string;
    readonly tree: string;
    readonly labels: string;
    readonly frame: string;
  } {
    const { settings } = this;
    const renderer =
      settings.renderer === 'cpu' || this.gpuProblem ? 'cpu' : 'webgpu';
    const scene = `${settings.size} ${settings.harp} ${renderer}`;
    const tree = `${scene} ${settings.builder} ${settings.leafLimit}`;
    const { layer, blend, maxSteps, maxTests } = settings;
    return {
      renderer,
      scene,
      tree,
      labels: `${tree} ${settings.level}`,
      frame: `${tree} ${JSON.stringify([this.size, this.camera])}`,
      look: [layer, blend, maxSteps, maxTests].join(' '),
    };
  }

  private async startRenderer(kind: RendererKind): Promise<void> {
    this.renderer?.destroy();
    this.renderer = null;
    this.image = null;
    this.done = { ...NOTHING_DONE };
    this.show({ status: 'loading', renderer: null, problem: null });
    let started: SceneRenderer | null = null;
    let lostEarly: Error | null = null;
    const onLost = (error: Error) => {
      if (!started) {
        lostEarly = error;
      } else if (this.renderer === started) {
        this.giveUpGpu(error);
      }
    };
    try {
      started = await this.options.renderers[kind](onLost, this.worker);
      if (lostEarly) {
        started.destroy();
        throw lostEarly;
      }
      this.renderer = started;
    } catch (error) {
      if (kind === 'cpu') {
        throw error;
      }
      this.giveUpGpu(error);
      return;
    }
    if (this.destroyed) {
      this.renderer.destroy();
      return;
    }
    this.done.renderer = kind;
    this.show({ renderer: kind, fallback: this.gpuProblem });
  }

  /** The CPU takes over; the reason shows on the page. */
  private giveUpGpu(error: unknown): void {
    const reason = error instanceof Error ? error.message : String(error);
    // browsers may give no reason; without one the GPU would be tried again
    this.gpuProblem = reason || 'The GPU stopped working.';
    this.wake();
  }

  private async loadScene(key: string): Promise<void> {
    this.show({ status: 'loading', frame: null, raysPerSecond: null });
    const { size, harp } = this.settings;
    const mesh = await this.worker.run({ kind: 'load', scene: { size, harp } })
      .result;
    this.renderer?.setMesh(mesh);
    this.image = null;
    this.done = { ...NOTHING_DONE, renderer: this.done.renderer, scene: key };
    this.triangles = mesh.triangleCount;
  }

  private async buildTree(key: string): Promise<void> {
    this.show({ status: 'building', frame: null, raysPerSecond: null });
    const { builder, leafLimit } = this.settings;
    const tree = await this.worker.run({ kind: 'build', builder, leafLimit })
      .result;
    this.renderer?.setTree(tree);
    this.image = null;
    const { renderer, scene } = this.done;
    this.done = { ...NOTHING_DONE, renderer, scene, tree: key };
    this.show({
      tree: {
        triangles: this.triangles,
        slots: tree.slots.length,
        nodes: tree.nodeCount,
        depth: tree.depth,
        sahCost: tree.sahCost,
        buildMs: tree.buildMs,
        bytes: tree.nodes.byteLength + tree.slots.byteLength,
      },
    });
  }

  private async labelBoxes(key: string): Promise<void> {
    const { level } = this.settings;
    const labels = await this.worker.run({ kind: 'labels', level }).result;
    this.renderer?.setLabels(labels);
    this.done.labels = key;
    this.done.look = null;
  }

  private async trace(key: string, quality: 'preview' | 'full'): Promise<void> {
    const { renderer } = this;
    if (!renderer) {
      return;
    }
    const full = fitSize(this.size, renderer.pixelBudget);
    const size =
      quality === 'full'
        ? full
        : fitSize(full, full.width * full.height * PREVIEW_SHARE);
    // from here on the canvas shows something else than the last full frame
    this.done.frame = null;
    this.image = null;
    if (quality === 'full') {
      this.show({ status: 'tracing' });
    }
    const traced = await renderer.trace({
      ...size,
      camera: cameraFloats(this.camera, this.size.width / this.size.height),
      readBack: quality === 'full',
      cancelled: () =>
        this.destroyed ||
        this.renderer !== renderer ||
        this.outdated(key, quality),
      progress: () => this.draw(),
    });
    if (!traced) {
      return;
    }
    this.done.preview = key;
    this.draw();
    if (quality === 'preview') {
      return;
    }
    this.done.frame = key;
    this.image = traced.image;
    const frame = traced.image?.stats() ?? null;
    this.show({
      status: 'ready',
      frame,
      raysPerSecond:
        frame && traced.traceMs ? (frame.rays / traced.traceMs) * 1000 : null,
    });
  }

  /**
   * A preview is worth finishing while the camera moves on, or nothing would
   * ever show on a slow device; a full frame is not.
   */
  private outdated(key: string, quality: 'preview' | 'full'): boolean {
    const { wanted } = this;
    return quality === 'full'
      ? key !== wanted.frame
      : this.done.tree !== wanted.tree ||
          this.done.renderer !== wanted.renderer;
  }

  private draw(): void {
    this.renderer?.draw(this.settings);
    this.done.look = this.wanted.look;
  }

  private show(change: Partial<LabState>): void {
    this.state = { ...this.state, ...change };
    if (!this.destroyed) {
      this.options.onState(this.state);
    }
  }
}
