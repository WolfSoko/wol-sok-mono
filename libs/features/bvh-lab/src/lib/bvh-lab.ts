import { LevelBoxes, MOST_BOXES } from './boxes/level-boxes';
import { NodeWidth, SIDE_IDS, SideId, Variant, variantKey } from './builders';
import { DepthAt } from './boxes/box-lines';
import { cameraFloats, OrbitCamera } from './camera';
import { FrameStats, HitImage, PixelHit } from './hits';
import { aimAtBox, aimAtRay, Ray, rayOf } from './ray/ray-view';
import { Box, RayPick, readWalk, WalkStep } from './ray/ray-walk';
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

/** The boxes of a tree's level, and which level that is. */
export interface ShownBoxes extends LevelBoxes {
  readonly level: number;
}

/** The ray that is followed, and its way through the tree of each side. */
export interface RayState {
  /** a new object for every pick */
  readonly pick: RayPick;
  readonly ray: Ray;
  /** whether every side on show is recorded */
  readonly complete: boolean;
  /** null while it is recorded, and for a side that is not shown */
  readonly walks: Readonly<Record<SideId, readonly WalkStep[] | null>>;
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
  /** null for a side whose boxes were not asked for or are on their way */
  readonly boxes: Readonly<Record<SideId, ShownBoxes | null>>;
  /** null while no ray is followed */
  readonly ray: RayState | null;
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
  boxes: { a: null, b: null },
  ray: null,
};

/** What one side shows, each part named by the settings it came from. */
interface SideDone {
  tree: string | null;
  labels: string | null;
  boxes: string | null;
  preview: string | null;
  frame: string | null;
  image: HitImage | null;
  /** the pick whose walk through this tree is recorded */
  walked: RayPick | null;
}

const newSide = (tree: string | null = null): SideDone => ({
  tree,
  labels: null,
  boxes: null,
  preview: null,
  frame: null,
  image: null,
  walked: null,
});

/** What a side should show. */
interface SideWanted {
  readonly tree: string;
  /** names the labels and the boxes: both belong to a level */
  readonly level: string;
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
  private pick: RayPick | null = null;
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
    if (!settings.boxes && this.settings.boxes) {
      // they would flash up once the switch is back on
      for (const side of SIDE_IDS) {
        this.sides[side].boxes = null;
        this.showBoxes(side, null);
      }
    }
    const { size, harp } = this.settings;
    if (settings.size !== size || settings.harp !== harp) {
      // another scene: the ray would start in the middle of nowhere
      this.stopRay();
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

  /**
   * How far away the surfaces of the side's picture are. Null while there is
   * no full picture from where the camera stands now.
   */
  public depthOf(side: SideId): DepthAt | null {
    const { image, frame } = this.sides[side];
    if (!image || frame !== this.wantedOf(side).frame) {
      return null;
    }
    const { width, height } = image;
    return (x, y) =>
      image.distanceAt(
        Math.min(height - 1, Math.floor(y * height)) * width +
          Math.min(width - 1, Math.floor(x * width))
      );
  }

  /** Follows the ray of the pixel at that place, 0–1 from the top left. */
  public followRay(x: number, y: number): void {
    const { width, height } = this.size;
    if (width === 0 || height === 0) {
      return;
    }
    // the pixels of a full frame, so that the walk is the one it counted
    const size = this.renderer
      ? fitSize(this.size, this.renderer.pixelBudget)
      : this.size;
    const pixel = (place: number, count: number): number =>
      Math.min(count - 1, Math.max(0, Math.floor(place * count)));
    this.pick = {
      ...size,
      camera: cameraFloats(this.camera, width / height),
      x: pixel(x, size.width),
      y: pixel(y, size.height),
    };
    // the last ray stays on show until this one is recorded
    this.wake();
  }

  public stopRay(): void {
    this.pick = null;
    if (this.state.ray) {
      this.show({ ray: null });
    }
  }

  /**
   * The camera beside the followed ray, on all of it or close to `box`. It
   * keeps the angles of `current` unless something is in the way. Null when
   * no ray is followed or the worker has been replaced meanwhile.
   */
  public async lookAtRay(
    box: Box | null,
    current: OrbitCamera | null
  ): Promise<OrbitCamera | null> {
    const ray = this.state.ray?.ray;
    if (!ray) {
      return null;
    }
    const aspect = this.size.width / this.size.height;
    const aim = box ? aimAtBox(ray, box, aspect) : aimAtRay(ray, aspect);
    try {
      return await this.worker.run({ kind: 'look', aim, current, aspect })
        .result;
    } catch {
      // whatever went wrong with the worker, the next job reports it
      return null;
    }
  }

  /**
   * Where the camera should go when it was turned into something beside the
   * ray; null when it can stay.
   */
  public async leaveTheWall(camera: OrbitCamera): Promise<OrbitCamera | null> {
    const ray = this.state.ray?.ray;
    try {
      return ray
        ? await this.worker.run({ kind: 'free', ray, camera }).result
        : null;
    } catch {
      return null;
    }
  }

  /** Starts over after a failure, with a worker that has not seen it. */
  public restart(): void {
    this.replaceWorker();
    this.gpuProblem = null;
    this.compareProblem = null;
    this.pick = null;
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
      this.nextSideJob((side) => this.nextWalkJob(side)) ??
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
    if (this.settings.boxes && done.boxes !== wanted.level) {
      return () => this.fetchBoxes(side, wanted.level);
    }
    return this.settings.layer === 'level' && done.labels !== wanted.level
      ? () => this.labelBoxes(side, wanted.level)
      : null;
  }

  private nextWalkJob(side: SideId): Job | null {
    const { pick } = this;
    return pick && this.sides[side].walked !== pick
      ? () => this.recordWalk(side, pick)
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
      level: `${tree} ${this.settings.level}`,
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
    this.show({ sides: { a: null, b: null }, boxes: { a: null, b: null } });
    SIDE_IDS.forEach((side) => this.forgetWalk(side));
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
    this.forgetWalk(side);
    this.showBoxes(side, null);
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

  private async recordWalk(side: SideId, pick: RayPick): Promise<void> {
    const done = this.sides[side];
    const steps = readWalk(
      await this.worker.run({ kind: 'record', side, pick }).result
    );
    done.walked = pick;
    if (this.pick !== pick) {
      return;
    }
    const known = this.state.ray?.pick === pick ? this.state.ray : null;
    this.show({
      ray: {
        pick,
        // every tree finds the same hit
        ray: known?.ray ?? rayOf(pick, steps[steps.length - 1].nearest),
        walks: { ...(known?.walks ?? { a: null, b: null }), [side]: steps },
        complete: false,
      },
    });
  }

  /** The tree is another one now, and so is the way through it. */
  private forgetWalk(side: SideId): void {
    const { ray } = this.state;
    if (ray?.walks[side]) {
      this.show({ ray: { ...ray, walks: { ...ray.walks, [side]: null } } });
    }
  }

  private async clearSideB(): Promise<void> {
    this.renderer?.clearSide('b');
    this.sides.b = newSide();
    this.forgetWalk('b');
    this.showBoxes('b', null);
    this.done.look = null;
    this.showSide('b', null);
    await this.worker.run({ kind: 'clear', side: 'b' }).result;
  }

  private async fetchBoxes(side: SideId, key: string): Promise<void> {
    const { level } = this.settings;
    const boxes = await this.worker.run({
      kind: 'boxes',
      side,
      level,
      most: MOST_BOXES,
    }).result;
    if (!this.settings.boxes) {
      // switched off meanwhile
      return;
    }
    this.sides[side].boxes = key;
    this.showBoxes(side, { ...boxes, level });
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
      // neither the boxes nor a click should wait for a slow frame
      (this.settings.boxes &&
        this.sides[side].boxes !== this.wantedOf(side).level) ||
      (this.pick !== null &&
        this.shown.some((id) => this.sides[id].walked !== this.pick)) ||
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

  private showBoxes(side: SideId, boxes: ShownBoxes | null): void {
    this.show({ boxes: { ...this.state.boxes, [side]: boxes } });
  }

  /** Which walks are missing depends on the sides on show, so always anew. */
  private withCompleteness(ray: RayState | null): RayState | null {
    const complete = this.shown.every((side) => ray?.walks[side]);
    return !ray || ray.complete === complete ? ray : { ...ray, complete };
  }

  private show(change: Partial<LabState>): void {
    this.state = { ...this.state, ...change };
    this.state = { ...this.state, ray: this.withCompleteness(this.state.ray) };
    if (!this.destroyed) {
      this.options.onState(this.state);
    }
  }
}
