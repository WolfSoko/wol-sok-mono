import { AmbientSplats, randomSplat } from './ambient-splats';
import { FluidBackend, FluidBackendKind, FluidSizes } from './backend';
import { FluidConfig, normalizeFluidConfig } from './config';
import { canvasPixelSize, gridSize, sameSize } from './grid';
import { SplatSink } from './pointer-input';
import { SplatRequest, toSplat } from './splats';
import { planStep } from './step-plan';

/** Calls back once per display frame, as `requestAnimationFrame`. */
export interface FrameScheduler {
  request(callback: (timeMs: number) => void): number;
  cancel(handle: number): void;
}

export const ANIMATION_FRAMES: FrameScheduler = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};

export interface FluidStats {
  readonly framesPerSecond: number;
}

export interface FluidSimulationOptions {
  /** Initial settings, normalised; the defaults where left out. */
  readonly config?: unknown;
  /** The GPU failed (device or context lost): the loop has stopped. */
  readonly onError?: (error: Error) => void;
  /** About once a second while running. */
  readonly onStats?: (stats: FluidStats) => void;
  readonly scheduler?: FrameScheduler;
  readonly random?: () => number;
  /** The device pixel ratio, read every frame. */
  readonly pixelRatio?: () => number;
}

/** The canvas as the simulation measures and resizes it. */
export type FluidCanvas = Pick<
  HTMLCanvasElement,
  'clientWidth' | 'clientHeight' | 'width' | 'height'
>;

/** The longest step a frame takes, in seconds: a resumed tab stays calm. */
export const MAX_STEP_SECONDS = 1 / 30;
/** The first frame has no frame before it: it steps as a 60 Hz frame. */
const FIRST_STEP_SECONDS = 1 / 60;
const MS_PER_SECOND = 1000;
/** Splats beyond this many per frame wait for the next frame. */
export const MAX_SPLATS_PER_FRAME = 48;
/** Splats queued while stopped beyond this many drop the oldest. */
const MAX_QUEUED_SPLATS = 4 * MAX_SPLATS_PER_FRAME;
/** A tap's burst: splats in a ring, pushing outwards. */
const BURST_SPLATS = 6;
const BURST_RING = 0.01;
const BURST_PUSH = 0.02;
const STATS_INTERVAL_MS = 1000;

/**
 * A running fluid on a canvas: the frame loop, sizes, splats and settings
 * around a {@link FluidBackend}, which does the GPU work. Create one with
 * `createFluidSimulation`.
 */
export class FluidSimulation implements SplatSink {
  private currentConfig: FluidConfig;
  private sizes?: FluidSizes;
  private readonly queued: SplatRequest[] = [];
  private readonly ambient: AmbientSplats;
  private readonly scheduler: FrameScheduler;
  private readonly random: () => number;
  private frameHandle?: number;
  private lastFrameTime?: number;
  private simulatedSeconds = 0;
  private statsFrames = 0;
  private statsSince?: number;
  private fps = 0;
  private state: 'idle' | 'running' | 'failed' | 'destroyed' = 'idle';

  public constructor(
    private readonly canvas: FluidCanvas,
    private readonly backend: FluidBackend,
    private readonly options: FluidSimulationOptions = {}
  ) {
    this.currentConfig = normalizeFluidConfig(options.config);
    this.scheduler = options.scheduler ?? ANIMATION_FRAMES;
    this.random = options.random ?? Math.random;
    this.ambient = new AmbientSplats(this.random);
  }

  public get backendKind(): FluidBackendKind {
    return this.backend.kind;
  }

  public get config(): FluidConfig {
    return this.currentConfig;
  }

  public get running(): boolean {
    return this.state === 'running';
  }

  public get framesPerSecond(): number {
    return this.fps;
  }

  /** Changes settings from the next frame on; invalid values are clamped. */
  public updateConfig(change: Partial<FluidConfig>): void {
    this.currentConfig = normalizeFluidConfig(
      { ...this.currentConfig, ...change },
      this.currentConfig
    );
  }

  public addSplat(request: SplatRequest): void {
    this.queued.push(request);
    if (this.queued.length > MAX_QUEUED_SPLATS) {
      this.queued.splice(0, this.queued.length - MAX_QUEUED_SPLATS);
    }
  }

  public burst(x: number, y: number, colorSeed: number): void {
    for (let i = 0; i < BURST_SPLATS; i++) {
      const angle = (i / BURST_SPLATS) * Math.PI * 2;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      this.addSplat({
        x: x + cos * BURST_RING,
        y: y + sin * BURST_RING,
        dx: cos * BURST_PUSH,
        dy: sin * BURST_PUSH,
        colorSeed,
      });
    }
  }

  /** Drops `count` splats at random places. */
  public randomSplats(count: number): void {
    for (let i = 0; i < count; i++) {
      this.addSplat(randomSplat(this.random));
    }
  }

  public start(): void {
    if (this.state !== 'idle') {
      return;
    }
    this.state = 'running';
    this.lastFrameTime = undefined;
    this.statsSince = undefined;
    this.statsFrames = 0;
    this.frameHandle = this.scheduler.request(this.onFrame);
  }

  public stop(): void {
    if (this.state === 'running') {
      this.state = 'idle';
    }
    if (this.frameHandle !== undefined) {
      this.scheduler.cancel(this.frameHandle);
      this.frameHandle = undefined;
    }
  }

  /** Stops and frees the GPU resources; the simulation is done. */
  public destroy(): void {
    if (this.state === 'destroyed') {
      return;
    }
    this.stop();
    this.state = 'destroyed';
    this.backend.destroy();
  }

  /** The GPU failed: stops for good and reports it once. */
  public fail(error: Error): void {
    if (this.state === 'failed' || this.state === 'destroyed') {
      return;
    }
    this.stop();
    this.state = 'failed';
    this.options.onError?.(error);
  }

  private readonly onFrame = (time: number): void => {
    this.frameHandle = this.scheduler.request(this.onFrame);
    try {
      this.step(time);
    } catch (error) {
      this.fail(error instanceof Error ? error : new Error(String(error)));
    }
  };

  private step(time: number): void {
    const dt = this.stepSeconds(time);
    this.simulatedSeconds += dt;
    const config = this.currentConfig;
    const sizes = this.resizeIfNeeded(config);
    const aspect = sizes.canvas.width / sizes.canvas.height;
    this.queued.push(...this.ambient.tick(dt, config.ambientSplatRate));
    for (const request of this.queued.splice(0, MAX_SPLATS_PER_FRAME)) {
      this.backend.splat(
        toSplat(request, config, aspect, this.simulatedSeconds)
      );
    }
    for (const { pass, iterations } of planStep(config)) {
      this.backend.runPass(pass, iterations, { dt, config });
    }
    this.backend.render(config);
    this.backend.flush();
    this.countFrame(time);
  }

  private stepSeconds(time: number): number {
    const last = this.lastFrameTime;
    this.lastFrameTime = time;
    if (last === undefined) {
      return FIRST_STEP_SECONDS;
    }
    return Math.min(
      MAX_STEP_SECONDS,
      Math.max(0, (time - last) / MS_PER_SECOND)
    );
  }

  private resizeIfNeeded(config: FluidConfig): FluidSizes {
    const sizes = this.measure(config);
    const previous = this.sizes;
    if (
      previous &&
      sameSize(previous.canvas, sizes.canvas) &&
      sameSize(previous.sim, sizes.sim) &&
      sameSize(previous.dye, sizes.dye)
    ) {
      return previous;
    }
    this.canvas.width = sizes.canvas.width;
    this.canvas.height = sizes.canvas.height;
    this.backend.resize(sizes);
    this.sizes = sizes;
    return sizes;
  }

  private measure(config: FluidConfig): FluidSizes {
    const canvas = canvasPixelSize(
      this.canvas.clientWidth,
      this.canvas.clientHeight,
      this.options.pixelRatio?.() ?? globalThis.devicePixelRatio ?? 1,
      config.maxPixelRatio
    );
    const shortSide = Math.min(canvas.width, canvas.height);
    // more dye cells than pixels would only cost
    const dyeResolution = Math.min(config.dyeResolution, shortSide);
    const simResolution = Math.min(config.simResolution, dyeResolution);
    return {
      canvas,
      sim: gridSize(simResolution, canvas.width, canvas.height),
      dye: gridSize(dyeResolution, canvas.width, canvas.height),
    };
  }

  private countFrame(time: number): void {
    this.statsSince ??= time;
    this.statsFrames++;
    const elapsed = time - this.statsSince;
    if (elapsed >= STATS_INTERVAL_MS) {
      this.fps = (this.statsFrames * MS_PER_SECOND) / elapsed;
      this.statsFrames = 0;
      this.statsSince = time;
      this.options.onStats?.({ framesPerSecond: this.fps });
    }
  }
}
