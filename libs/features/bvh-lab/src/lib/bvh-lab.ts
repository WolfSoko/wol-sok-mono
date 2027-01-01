import { NodeWidth, SIDE_IDS, SideId, Variant, variantKey } from './builders';
import { cameraFloats, OrbitCamera } from './camera';
import { FrameStats, HitImage, PixelHit } from './hits';
import {
  fitSize,
  FrameSize,
  NoRoomError,
  RendererKind,
  SceneRenderer,
} from './renderer';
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
  /** nodes and slots; the triangles come on top in every layout */
  readonly bytes: number;
}

/** What one side shows, with the variant the numbers belong to. */
export interface SideState {
  readonly variant: Variant;
  readonly tree: TreeStats | null;
  readonly frame: FrameStats | null;
  /** primary and shadow rays; null where the GPU has no clock to ask */
  readonly raysPerSecond: number | null;
}

export interface LabState {
  readonly status: LabStatus;
  readonly renderer: RendererKind | null;
  /** why the CPU took over from WebGPU */
  readonly fallback: string | null;
  readonly problem: string | null;
  /** why the second side could not be shown */
  readonly compareProblem: string | null;
  /** null for a side that has no tree yet or is not shown */
  readonly sides: Readonly<Record<SideId, SideState | null>>;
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

/** Bytes of a node by boxes per node, without the triangles between them. */
const NODE_BYTES: Readonly<Record<NodeWidth, number>> = { 2: 64, 4: 64, 8: 80 };

/** How long the camera rests before a full frame replaces the previews. */
const REST_MS = 160;
/** Between two looks at a frame still being traced. */
const PROGRESS_MS = 100;
/**
 * And at least this many times as long as the last drawing took: on the CPU
 * renderer drawing shades every pixel on the page's own thread, which must
 * stay free for the visitor.
 */
const PROGRESS_REST = 5;

/** A preview has this share of the full frame's pixels. */
const PREVIEW_SHARE = 1 / 4;

const START: LabState = {
  status: 'loading',
  renderer: null,
  fallback: null,
  problem: null,
  compareProblem: null,
  sides: { a: null, b: null },
};

/** What one side shows, each part named by the settings it came from. */
interface SideDone {
  tree: string | null;
  labels: string | null;
  preview: string | null;
  frame: string | null;
  image: HitImage | null;
}

const newSide = (tree: string | null = null): SideDone => ({
  tree,
  labels: null,
  preview: null,
  frame: null,
  image: null,
});

/** What a side should show. */
interface SideWanted {
  readonly tree: string;
  readonly labels: string;
  readonly frame: string;
}

type Job = () => Promise<void> | void;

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
  private readonly done = {
    renderer: null as RendererKind | null,
    scene: null as string | null,
    look: null as string | null,
  };
  private sides: Record<SideId, SideDone> = { a: newSide(), b: newSide() };
  private renderer: SceneRenderer | null = null;
  private movedAt = -Infinity;
  private nextProgressAt = -Infinity;
  private restTimer?: ReturnType<typeof setTimeout>;
  private working = false;
  private triangles = 0;
  private gpuProblem: string | null = null;
  private compareProblem: string | null = null;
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
    if (settings.compare && !this.settings.compare) {
      this.compareProblem = null;
      this.show({ compareProblem: null });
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
    const side = this.comparing && x >= this.settings.divider ? 'b' : 'a';
    const { image } = this.sides[side];
    if (!image || x < 0 || y < 0 || x >= 1 || y >= 1) {
      return null;
    }
    const row = Math.floor(y * image.height);
    return image.at(row * image.width + Math.floor(x * image.width));
  }

  /** Starts over after a failure, with a worker that has not seen it. */
  public restart(): void {
    this.replaceWorker();
    this.gpuProblem = null;
    this.compareProblem = null;
    this.show({ ...START });
    this.wake();
  }

  public destroy(): void {
    this.destroyed = true;
    clearTimeout(this.restTimer);
    this.renderer?.destroy();
    this.worker.destroy();
  }

  private get comparing(): boolean {
    return this.settings.compare && this.compareProblem === null;
  }

  private get shown(): readonly SideId[] {
    return this.comparing ? SIDE_IDS : ['a'];
  }

  private replaceWorker(): void {
    this.worker.destroy();
    this.worker = this.options.startWorker();
    // its scene and trees are gone, and the CPU renderer holds on to the old one
    this.done.renderer = null;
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
      this.settle();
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

  /** Nothing is missing: said once, whichever job was the last. */
  private settle(): void {
    const complete = this.shown.every(
      (side) => this.sides[side].frame === this.wantedOf(side).frame
    );
    if (complete && !this.destroyed && this.state.status !== 'ready') {
      this.show({ status: 'ready' });
    }
  }

  /**
   * A GPU can fail in the middle of any job, often before it reports itself
   * lost; the CPU takes over then too. The worker's errors are nobody's else.
   */
  private async attempt(job: Job): Promise<void> {
    try {
      await job();
    } catch (error) {
      if (
        this.comparing &&
        // before there is a scene, a second tree is not what failed
        this.done.scene !== null &&
        !this.destroyed &&
        (error instanceof NoRoomError || error instanceof WorkerError)
      ) {
        this.dropSideB(error);
        return;
      }
      if (this.renderer?.kind !== 'webgpu' || error instanceof WorkerError) {
        throw error;
      }
      this.giveUpGpu(error);
    }
  }

  /** The first thing that is missing, in the order things depend on it. */
  private nextJob(): Job | null {
    const { done } = this;
    const { renderer, scene, look } = this.wanted;
    if (this.destroyed || this.size.width === 0 || this.size.height === 0) {
      return null;
    }
    if (done.renderer !== renderer) {
      return () => this.startRenderer(renderer);
    }
    if (done.scene !== scene) {
      return () => this.loadScene(scene);
    }
    if (!this.comparing && this.sides.b.tree !== null) {
      return () => this.clearSideB();
    }
    return (
      this.nextSideJob((side, wanted) => this.nextTreeJob(side, wanted)) ??
      this.nextSideJob((side, wanted) => this.nextPreviewJob(side, wanted)) ??
      this.nextSideJob((side, wanted) => this.nextFrameJob(side, wanted)) ??
      (done.look === look ? null : () => this.draw())
    );
  }

  private nextSideJob(
    next: (side: SideId, wanted: SideWanted) => Job | null
  ): Job | null {
    for (const side of this.shown) {
      const job = next(side, this.wantedOf(side));
      if (job) {
        return job;
      }
    }
    return null;
  }

  private nextTreeJob(side: SideId, wanted: SideWanted): Job | null {
    const done = this.sides[side];
    if (done.tree !== wanted.tree) {
      return () => this.buildTree(side, wanted.tree);
    }
    return this.settings.layer === 'level' && done.labels !== wanted.labels
      ? () => this.labelBoxes(side, wanted.labels)
      : null;
  }

  private nextPreviewJob(side: SideId, { frame }: SideWanted): Job | null {
    const done = this.sides[side];
    return done.frame === frame || done.preview === frame
      ? null
      : () => this.trace(side, frame, 'preview');
  }

  private nextFrameJob(side: SideId, { frame }: SideWanted): Job | null {
    return this.moving || this.sides[side].frame === frame
      ? null
      : () => this.trace(side, frame, 'full');
  }

  private get moving(): boolean {
    return performance.now() - this.movedAt < REST_MS;
  }

  private get wanted(): {
    readonly renderer: RendererKind;
    readonly scene: string;
    readonly look: string;
  } {
    const { settings } = this;
    const renderer =
      settings.renderer === 'cpu' || this.gpuProblem ? 'cpu' : 'webgpu';
    const { layer, blend, maxSteps, maxTests, divider } = settings;
    return {
      renderer,
      scene: `${settings.size} ${settings.harp}`,
      look: [
        layer,
        blend,
        maxSteps,
        maxTests,
        this.comparing ? divider : null,
      ].join(' '),
    };
  }

  private wantedOf(side: SideId): SideWanted {
    const tree = variantKey(this.settings.variants[side]);
    return {
      tree,
      labels: `${tree} ${this.settings.level}`,
      frame: `${tree} ${JSON.stringify([this.size, this.camera])}`,
    };
  }

  private async startRenderer(kind: RendererKind): Promise<void> {
    this.renderer?.destroy();
    this.renderer = null;
    this.forgetScene();
    this.done.renderer = null;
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

  /** Without a scene there are no trees either. */
  private forgetScene(): void {
    this.done.scene = null;
    this.done.look = null;
    this.sides = { a: newSide(), b: newSide() };
    this.show({ sides: { a: null, b: null } });
  }

  private async loadScene(key: string): Promise<void> {
    this.forgetScene();
    this.show({ status: 'loading' });
    const { size, harp } = this.settings;
    const mesh = await this.worker.run({ kind: 'load', scene: { size, harp } })
      .result;
    this.renderer?.setMesh(mesh);
    this.done.scene = key;
    this.triangles = mesh.triangleCount;
  }

  private async buildTree(side: SideId, key: string): Promise<void> {
    const variant = this.settings.variants[side];
    this.sides[side] = newSide();
    this.showSide(side, null);
    this.show({ status: 'building' });
    const tree = await this.worker.run({ kind: 'build', side, variant }).result;
    await this.renderer?.setTree(side, tree);
    this.sides[side] = newSide(key);
    this.showSide(side, {
      variant,
      tree: {
        triangles: this.triangles,
        slots: tree.slots.length,
        nodes: tree.nodeCount,
        depth: tree.depth,
        sahCost: tree.sahCost,
        buildMs: tree.buildMs,
        bytes: tree.nodeCount * NODE_BYTES[tree.width] + tree.slots.byteLength,
      },
      frame: null,
      raysPerSecond: null,
    });
  }

  /**
   * Two trees may not fit, whichever job runs out of room. The page goes on
   * with side A alone; the worker is replaced, since TinyBVH may have stopped
   * halfway, and the renderer with it.
   */
  private dropSideB(error: Error): void {
    this.compareProblem = error.message || 'The second tree found no room.';
    this.show({ compareProblem: this.compareProblem });
    this.replaceWorker();
  }

  private async clearSideB(): Promise<void> {
    this.renderer?.clearSide('b');
    this.sides.b = newSide();
    this.done.look = null;
    this.showSide('b', null);
    await this.worker.run({ kind: 'clear', side: 'b' }).result;
  }

  private async labelBoxes(side: SideId, key: string): Promise<void> {
    const { level } = this.settings;
    const labels = await this.worker.run({ kind: 'labels', side, level })
      .result;
    await this.renderer?.setLabels(side, labels);
    this.sides[side].labels = key;
    this.done.look = null;
  }

  private async trace(
    side: SideId,
    key: string,
    quality: 'preview' | 'full'
  ): Promise<void> {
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
    const done = this.sides[side];
    done.frame = null;
    done.image = null;
    const shown = this.state.sides[side];
    if (shown?.frame) {
      // its numbers belong to the last view
      this.showSide(side, { ...shown, frame: null, raysPerSecond: null });
    }
    if (quality === 'full') {
      this.show({ status: 'tracing' });
    }
    const traced = await renderer.trace(side, {
      ...size,
      camera: cameraFloats(this.camera, this.size.width / this.size.height),
      readBack: quality === 'full',
      cancelled: () =>
        this.destroyed ||
        this.renderer !== renderer ||
        this.outdated(side, key, quality),
      progress: () => this.drawProgress(),
    });
    if (!traced) {
      return;
    }
    done.preview = key;
    this.draw();
    if (quality === 'preview') {
      return;
    }
    done.frame = key;
    done.image = traced.image;
    const frame = traced.image?.stats() ?? null;
    const state = this.state.sides[side];
    this.showSide(
      side,
      state && {
        ...state,
        frame,
        raysPerSecond:
          frame && traced.traceMs ? (frame.rays / traced.traceMs) * 1000 : null,
      }
    );
  }

  /**
   * A preview is worth finishing while the camera moves on, or nothing would
   * ever show on a slow device; a full frame is not.
   */
  private outdated(
    side: SideId,
    key: string,
    quality: 'preview' | 'full'
  ): boolean {
    const { renderer, scene } = this.wanted;
    const { tree, frame } = this.wantedOf(side);
    return (
      this.done.renderer !== renderer ||
      this.done.scene !== scene ||
      !this.shown.includes(side) ||
      (quality === 'full' ? key !== frame : this.sides[side].tree !== tree)
    );
  }

  /** The frame so far; its last part is drawn by `trace` itself. */
  private drawProgress(): void {
    const start = performance.now();
    if (start < this.nextProgressAt) {
      return;
    }
    this.draw();
    const end = performance.now();
    this.nextProgressAt =
      end + Math.max(PROGRESS_MS, (end - start) * PROGRESS_REST);
  }

  private draw(): void {
    this.renderer?.draw(
      this.settings,
      this.comparing ? this.settings.divider : null
    );
    this.done.look = this.wanted.look;
  }

  private showSide(side: SideId, state: SideState | null): void {
    this.show({ sides: { ...this.state.sides, [side]: state } });
  }

  private show(change: Partial<LabState>): void {
    this.state = { ...this.state, ...change };
    if (!this.destroyed) {
      this.options.onState(this.state);
    }
  }
}
