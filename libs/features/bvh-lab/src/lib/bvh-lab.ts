import { LevelBoxes, MOST_BOXES } from './boxes/level-boxes';
import { NodeWidth, SIDE_IDS, SideId, Variant, variantKey } from './builders';
import { DepthAt } from './boxes/box-lines';
import { cameraFloats, OrbitCamera } from './camera';
import { FrameStats, HitImage, PixelHit } from './hits';
import { lightFloats } from './light/light';
import { LightStats } from './light/lit-image';
import { aimAtBox, aimAtRay, Ray, rayOf } from './ray/ray-view';
import { Box, RayPick, readWalk, WalkStep } from './ray/ray-walk';
import {
  fitSize,
  FrameSize,
  LitPass,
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
  /** how many passes of the full light the picture has */
  readonly passes: number;
  /** null until the first of them is complete */
  readonly light: LightStats | null;
}

export type LightKind = 'simple' | 'full';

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
  /** the light the picture is to have */
  readonly light: LightKind;
  /** why it is the simple one although the full one was to be expected */
  readonly lightProblem: string | null;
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

/**
 * A full pass that takes longer makes for no pleasant picture: unless the
 * visitor chose the full light, the page goes back to the simple one.
 */
const SLOW_PASS_MS = 4000;

/** A preview has this share of the full frame's pixels. */
const PREVIEW_SHARE = 1 / 4;

const START: LabState = {
  status: 'loading',
  renderer: null,
  fallback: null,
  problem: null,
  light: 'simple',
  lightProblem: null,
  compareProblem: null,
  sides: { a: null, b: null },
  boxes: { a: null, b: null },
  ray: null,
};

/** The passes of the full light a side has at full size. */
interface LightDone {
  readonly key: string;
  /** each starts from other random numbers, interrupted ones too */
  readonly tried: number;
  readonly passes: number;
}

/** What one side shows, each part named by the settings it came from. */
interface SideDone {
  tree: string | null;
  labels: string | null;
  boxes: string | null;
  preview: string | null;
  frame: string | null;
  image: HitImage | null;
  lightPreview: string | null;
  light: LightDone | null;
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
  lightPreview: null,
  light: null,
  walked: null,
});

/** What a side should show. */
interface SideWanted {
  readonly tree: string;
  /** names the labels and the boxes: both belong to a level */
  readonly level: string;
  readonly frame: string;
  readonly light: string;
}

/** What a picture is made from; what changes meanwhile is for the next one. */
interface View {
  readonly size: FrameSize;
  readonly camera: OrbitCamera;
  readonly settings: LabSettings;
}

type Quality = 'preview' | 'full';

type Job = () => Promise<void> | void;

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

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
  private lightProblem: string | null = null;
  private pick: RayPick | null = null;
  /** of a job for the camera, until the next job throws it */
  private cameraFault: { readonly error: unknown } | null = null;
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
    if (
      (settings.light !== this.settings.light && settings.light !== 'simple') ||
      settings.renderer !== this.settings.renderer ||
      settings.size !== this.settings.size
    ) {
      // what was too slow before may be fast enough now
      this.lightProblem = null;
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
    const other = (['bounces', 'sun', 'sunHeight', 'lamps'] as const).some(
      (key) => settings[key] !== this.settings[key]
    );
    if (other) {
      // the numbers belong to the light before
      for (const side of SIDE_IDS) {
        this.sides[side].light = null;
        this.sides[side].lightPreview = null;
        this.showLight(side, 0, null);
      }
    }
    this.settings = settings;
    this.show({});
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
   * no ray is followed or the worker failed or has been replaced meanwhile.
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
    const { worker } = this;
    try {
      return await worker.run({ kind: 'look', aim, current, aspect }).result;
    } catch (error) {
      this.reportCameraFault(worker, error);
      return null;
    }
  }

  /**
   * Where the camera should go when it was turned into something beside the
   * ray; null when it can stay.
   */
  public async leaveTheWall(camera: OrbitCamera): Promise<OrbitCamera | null> {
    const ray = this.state.ray?.ray;
    if (!ray) {
      return null;
    }
    const { worker } = this;
    try {
      return await worker.run({ kind: 'free', ray, camera }).result;
    } catch (error) {
      this.reportCameraFault(worker, error);
      return null;
    }
  }

  /**
   * The camera's jobs run beside the others, whose loop would show its own
   * status over the fault. So the loop throws it, and handles it like the
   * fault of any other job. A replaced worker rejects its jobs on purpose.
   */
  private reportCameraFault(worker: WorkerClient, error: unknown): void {
    if (worker === this.worker) {
      this.cameraFault = { error };
      this.wake();
    }
  }

  /** Starts over after a failure, with a worker that has not seen it. */
  public restart(): void {
    this.replaceWorker();
    this.gpuProblem = null;
    this.compareProblem = null;
    this.lightProblem = null;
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

  private get fullLight(): boolean {
    const { light } = this.settings;
    return (
      this.lightProblem === null &&
      (light === 'full' ||
        (light === 'auto' && this.wanted.renderer === 'webgpu'))
    );
  }

  private get shown(): readonly SideId[] {
    return this.comparing ? SIDE_IDS : ['a'];
  }

  private replaceWorker(): void {
    this.worker.destroy();
    this.worker = this.options.startWorker();
    this.cameraFault = null;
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
        this.show({ status: 'failed', problem: messageOf(error) });
      }
    } finally {
      this.working = false;
    }
  }

  /** Nothing is missing: said once, whichever job was the last. */
  private settle(): void {
    const complete = this.shown.every((side) => {
      const { frame, light } = this.wantedOf(side);
      const done = this.sides[side];
      // further passes only make the picture cleaner
      return (
        done.frame === frame &&
        (!this.fullLight ||
          (done.light?.key === light && done.light.passes > 0))
      );
    });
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
    if (this.destroyed) {
      return null;
    }
    // a second side can only be given up for it once there is a scene
    if (this.cameraFault && done.scene !== null) {
      const { error } = this.cameraFault;
      return () => this.throwCameraFault(error);
    }
    if (this.size.width === 0 || this.size.height === 0) {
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
      this.nextPreviewJob() ??
      this.nextSideJob((side, wanted) => this.nextFrameJob(side, wanted)) ??
      // before the passes: a change of the layer should not wait for them
      (done.look === look ? null : () => this.draw()) ??
      this.nextLightJob()
    );
  }

  /** Cleared first, so that the lab does not meet it again once it goes on. */
  private throwCameraFault(error: unknown): never {
    this.cameraFault = null;
    throw error;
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

  private nextPreviewJob(): Job | null {
    const sides = this.shown.filter(
      (side) => this.needsPreview(side) || this.needsGlimpse(side)
    );
    return sides.length === 0 ? null : () => this.preview(sides);
  }

  private needsPreview(side: SideId): boolean {
    const { frame } = this.wantedOf(side);
    const done = this.sides[side];
    return done.frame !== frame && done.preview !== frame;
  }

  /** Whether the full light has no small picture of this view yet. */
  private needsGlimpse(side: SideId): boolean {
    const { light } = this.wantedOf(side);
    const done = this.sides[side];
    return (
      this.fullLight && done.lightPreview !== light && done.light?.key !== light
    );
  }

  private nextFrameJob(side: SideId, { frame }: SideWanted): Job | null {
    return this.moving || this.sides[side].frame === frame
      ? null
      : async () => void (await this.trace(side, 'full', this.view));
  }

  /** The next pass, for the side that has fewer of them. */
  private nextLightJob(): Job | null {
    if (!this.fullLight || this.moving) {
      return null;
    }
    const waiting = this.shown
      .map((side) => {
        const { light } = this.wantedOf(side);
        const done = this.sides[side].light;
        return { side, light, passes: done?.key === light ? done.passes : 0 };
      })
      .filter(({ passes }) => passes < this.settings.passes)
      .sort((one, other) => one.passes - other.passes);
    if (waiting.length === 0) {
      return null;
    }
    const [{ side }] = waiting;
    return async () => void (await this.addLight(side, 'full', this.view));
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
    const { layer, blend, maxSteps, maxTests, maxAllSteps, divider } = settings;
    return {
      renderer,
      scene: `${settings.size} ${settings.harp}`,
      look: [
        layer,
        blend,
        maxSteps,
        maxTests,
        maxAllSteps,
        this.state.light,
        this.comparing ? divider : null,
      ].join(' '),
    };
  }

  private get view(): View {
    const { size, camera, settings } = this;
    return { size, camera, settings };
  }

  private wantedOf(side: SideId, view: View = this.view): SideWanted {
    const { size, camera, settings } = view;
    const tree = variantKey(settings.variants[side]);
    const frame = `${tree} ${JSON.stringify([size, camera])}`;
    const { bounces, sun, sunHeight, lamps } = settings;
    return {
      tree,
      level: `${tree} ${settings.level}`,
      frame,
      light: `${frame} ${[bounces, sun, sunHeight, lamps].join(' ')}`,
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
    // browsers may give no reason; without one the GPU would be tried again
    this.gpuProblem = messageOf(error) || 'The GPU stopped working.';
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
      passes: 0,
      light: null,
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

  /**
   * A small picture of every side, all from one view: were each a job of its
   * own, a moving camera would outdate the first before the last had its turn.
   */
  private async preview(sides: readonly SideId[]): Promise<void> {
    const { view } = this;
    for (const side of sides) {
      if (
        this.needsPreview(side) &&
        !(await this.trace(side, 'preview', view))
      ) {
        return;
      }
      if (this.fullLight && !(await this.addLight(side, 'preview', view))) {
        return;
      }
    }
    if (this.fullLight) {
      this.draw();
    }
  }

  /** False when it was cancelled. */
  private async trace(
    side: SideId,
    quality: Quality,
    view: View
  ): Promise<boolean> {
    const { renderer } = this;
    if (!renderer) {
      return false;
    }
    const key = this.wantedOf(side, view).frame;
    const camera = cameraFloats(
      view.camera,
      view.size.width / view.size.height
    );
    // from here on the canvas shows something else than the last full frame
    const done = this.sides[side];
    done.frame = null;
    done.image = null;
    if (done.light?.key !== this.wantedOf(side).light) {
      // passes and their numbers go together: back at the last view both are new
      done.light = null;
      this.showLight(side, 0, null);
    }
    const shown = this.state.sides[side];
    if (shown?.frame) {
      // its numbers belong to the last view
      this.showSide(side, {
        ...shown,
        frame: null,
        raysPerSecond: null,
      });
    }
    if (quality === 'full') {
      this.show({ status: 'tracing' });
    }
    // it would flash up in the simple light
    const beforeLight = quality === 'preview' && this.fullLight;
    const traced = await renderer.trace(side, {
      ...this.sizeOf(quality, renderer, view.size),
      camera,
      readBack: quality === 'full',
      cancelled: () =>
        this.destroyed ||
        this.renderer !== renderer ||
        this.outdated(side, quality, this.wantedOf(side).frame !== key),
      progress: () => {
        if (!beforeLight) {
          this.drawProgress();
        }
      },
    });
    if (!traced) {
      return false;
    }
    done.preview = key;
    if (!beforeLight) {
      this.draw();
    }
    if (quality === 'preview') {
      return true;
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
    return true;
  }

  private sizeOf(
    quality: Quality,
    { pixelBudget }: SceneRenderer,
    size: FrameSize
  ): FrameSize {
    const full = fitSize(size, pixelBudget);
    return quality === 'full'
      ? full
      : fitSize(full, full.width * full.height * PREVIEW_SHARE);
  }

  /**
   * A pass of the full light: a small one on its own, or one more at full
   * size. False when it did not get done.
   */
  private async addLight(
    side: SideId,
    quality: Quality,
    view: View
  ): Promise<boolean> {
    const { renderer } = this;
    if (!renderer) {
      return false;
    }
    const { settings, size } = view;
    const key = this.wantedOf(side, view).light;
    const done = this.sides[side];
    const before =
      quality === 'full' && done.light?.key === key
        ? done.light
        : { key, tried: 0, passes: 0 };
    const passes = before.passes + 1;
    if (passes === 1 && !this.moving) {
      this.show({ status: 'tracing' });
    }
    const limit =
      settings.light === 'auto'
        ? SLOW_PASS_MS * (quality === 'full' ? 1 : PREVIEW_SHARE)
        : Infinity;
    let start: number | null = null;
    let slow = false;
    let lit: LitPass | null;
    try {
      lit = await renderer.light(side, {
        ...this.sizeOf(quality, renderer, size),
        camera: cameraFloats(view.camera, size.width / size.height),
        light: lightFloats(settings, before.tried),
        first: before.passes === 0,
        readBack:
          quality === 'full' && (passes === 1 || passes === settings.passes),
        cancelled: () => {
          // from the first part on: compiling the shader is no sign of a slow GPU
          start ??= performance.now();
          slow ||= performance.now() - start > limit;
          const stop =
            slow ||
            this.destroyed ||
            this.renderer !== renderer ||
            !this.fullLight ||
            this.outdated(side, quality, this.wantedOf(side).light !== key);
          if (!stop && quality === 'full' && this.lookChanged) {
            // neither a layer nor the divider waits for a slow pass
            this.draw();
          }
          return stop;
        },
      });
    } catch (error) {
      if (!(error instanceof NoRoomError)) {
        throw error;
      }
      this.giveUpFullLight('there is no memory left for it');
      return false;
    }
    if (slow) {
      this.giveUpFullLight('it is too slow on this device');
      return false;
    }
    if (!lit) {
      if (before.passes > 0) {
        // some pixels have this sample already: the next one must differ
        done.light = { ...before, tried: before.tried + 1 };
      }
      return false;
    }
    if (quality === 'preview') {
      done.lightPreview = key;
      done.light = null;
      this.showLight(side, 0, null);
      return true;
    }
    if (this.wantedOf(side).light !== key) {
      // changed while the numbers were read
      return false;
    }
    done.light = { key, tried: before.tried + 1, passes };
    this.draw();
    this.showLight(side, passes, lit.stats);
    this.settle();
    return true;
  }

  private get lookChanged(): boolean {
    return this.done.look !== this.wanted.look;
  }

  private showLight(
    side: SideId,
    passes: number,
    stats: LightStats | null
  ): void {
    const shown = this.state.sides[side];
    if (shown) {
      const light = stats ?? (passes === 0 ? null : shown.light);
      this.showSide(side, { ...shown, passes, light });
    }
  }

  private giveUpFullLight(reason: string): void {
    this.lightProblem = reason;
    this.show({});
  }

  /**
   * A preview is worth finishing while the camera moves on, or nothing would
   * ever show on a slow device; a full frame is not.
   */
  private outdated(side: SideId, quality: Quality, changed: boolean): boolean {
    const { renderer, scene } = this.wanted;
    const { tree, level } = this.wantedOf(side);
    return (
      this.done.renderer !== renderer ||
      this.done.scene !== scene ||
      !this.shown.includes(side) ||
      // neither the boxes nor a click should wait for a slow frame
      (this.settings.boxes && this.sides[side].boxes !== level) ||
      (this.settings.layer === 'level' && this.sides[side].labels !== level) ||
      (this.pick !== null &&
        this.shown.some((id) => this.sides[id].walked !== this.pick)) ||
      (quality === 'full' ? changed : this.sides[side].tree !== tree)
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
      { ...this.settings, full: this.fullLight },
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
    this.state = {
      ...this.state,
      ray: this.withCompleteness(this.state.ray),
      light: this.fullLight ? 'full' : 'simple',
      lightProblem: this.lightProblem,
    };
    if (!this.destroyed) {
      this.options.onState(this.state);
    }
  }
}
