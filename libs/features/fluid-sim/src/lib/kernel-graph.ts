import { FluidSizes, PassContext } from './backend';
import { GridSize } from './grid';
import { Splat } from './splats';
import { FluidPass, viscosityWeight } from './step-plan';

/**
 * The GPU programs a step is made of. Each reads up to two grids (`a`,
 * `b`) and writes one; both backends have a shader for every kernel.
 */
export type FluidKernel =
  | 'splat'
  | 'curl'
  | 'vorticity'
  | 'diffuse'
  | 'divergence'
  | 'scale'
  | 'pressure'
  | 'gradient-subtract'
  | 'advect';

export const FLUID_KERNELS: readonly FluidKernel[] = [
  'splat',
  'curl',
  'vorticity',
  'diffuse',
  'divergence',
  'scale',
  'pressure',
  'gradient-subtract',
  'advect',
];

/**
 * The uniforms every kernel gets; each reads the ones it needs. The same
 * object is passed for every iteration of a pass, so a backend can keep
 * its uniforms when it sees the object again.
 */
export interface KernelParams {
  /** one cell of the velocity grid, in grid shares */
  readonly texel: readonly [number, number];
  /** splat centre */
  readonly point: readonly [number, number];
  /** splat velocity (x, y) or dye (r, g, b) */
  readonly value: readonly [number, number, number, number];
  readonly dt: number;
  /** canvas width / height */
  readonly aspect: number;
  /** splat radius term */
  readonly radius: number;
  /** fading per second, for advection */
  readonly dissipation: number;
  /** vorticity strength, viscosity weight or pressure decay */
  readonly amount: number;
}

/** Channels a grid needs: pressure 1, velocity 2, dye 4. */
export type GridChannels = 1 | 2 | 4;

/** What a backend provides for the graph: grids and kernel runs. */
export interface KernelDevice<T> {
  createGrid(size: GridSize, channels: GridChannels): T;
  destroyGrid(grid: T): void;
  /** Runs `kernel` over every cell of `output`, reading `a` and `b`. */
  dispatch(
    kernel: FluidKernel,
    params: KernelParams,
    a: T,
    b: T | undefined,
    output: T
  ): void;
}

/** Two grids of which one is read while the other is written. */
export class PingPong<T> {
  public constructor(
    public read: T,
    public write: T
  ) {}

  public swap(): void {
    [this.read, this.write] = [this.write, this.read];
  }
}

interface Grids<T> {
  readonly velocity: PingPong<T>;
  readonly diffusion: PingPong<T>;
  readonly pressure: PingPong<T>;
  readonly dye: PingPong<T>;
  readonly divergence: T;
  readonly curl: T;
  readonly simTexel: readonly [number, number];
  readonly aspect: number;
}

const NO_VALUE = [0, 0, 0, 0] as const;

/**
 * Which grids each pass reads and writes, shared by both backends, so
 * they compute the same fluid and differ only in how they run a kernel.
 */
export class KernelGraph<T> {
  private grids?: Grids<T>;

  public constructor(private readonly device: KernelDevice<T>) {}

  /** The dye as the last pass left it, for drawing. */
  public get dye(): T {
    return this.required().dye.read;
  }

  /** One dye cell, in grid shares. */
  public get dyeTexel(): readonly [number, number] {
    return this.dyeTexelValue;
  }

  private dyeTexelValue: readonly [number, number] = [1, 1];

  public resize(sizes: FluidSizes): void {
    this.destroy();
    const pair = (size: GridSize, channels: GridChannels): PingPong<T> =>
      new PingPong(
        this.device.createGrid(size, channels),
        this.device.createGrid(size, channels)
      );
    this.grids = {
      velocity: pair(sizes.sim, 2),
      diffusion: pair(sizes.sim, 2),
      pressure: pair(sizes.sim, 1),
      dye: pair(sizes.dye, 4),
      divergence: this.device.createGrid(sizes.sim, 1),
      curl: this.device.createGrid(sizes.sim, 1),
      simTexel: [1 / sizes.sim.width, 1 / sizes.sim.height],
      aspect: sizes.canvas.width / sizes.canvas.height,
    };
    this.dyeTexelValue = [1 / sizes.dye.width, 1 / sizes.dye.height];
  }

  public splat(splat: Splat): void {
    const grids = this.required();
    const base = {
      ...this.params(grids, 0),
      point: [splat.x, splat.y] as const,
      radius: splat.radius,
    };
    this.runOn(grids.velocity, 'splat', {
      ...base,
      value: [splat.dx, splat.dy, 0, 0],
    });
    this.runOn(grids.dye, 'splat', {
      ...base,
      value: [splat.color[0], splat.color[1], splat.color[2], 0],
    });
  }

  public runPass(
    pass: FluidPass,
    iterations: number,
    { dt, config }: PassContext
  ): void {
    const grids = this.required();
    const params = this.params(grids, dt);
    switch (pass) {
      case 'curl':
        this.device.dispatch(
          'curl',
          params,
          grids.velocity.read,
          undefined,
          grids.curl
        );
        return;
      case 'vorticity':
        this.device.dispatch(
          'vorticity',
          { ...params, amount: config.vorticity },
          grids.velocity.read,
          grids.curl,
          grids.velocity.write
        );
        grids.velocity.swap();
        return;
      case 'diffuse':
        this.diffuse(
          grids,
          { ...params, amount: viscosityWeight(config.viscosity, dt) },
          iterations
        );
        return;
      case 'divergence':
        this.device.dispatch(
          'divergence',
          params,
          grids.velocity.read,
          undefined,
          grids.divergence
        );
        return;
      case 'pressure-decay':
        this.runOn(grids.pressure, 'scale', {
          ...params,
          amount: config.pressure,
        });
        return;
      case 'pressure':
        for (let i = 0; i < iterations; i++) {
          this.runOn(grids.pressure, 'pressure', params, grids.divergence);
        }
        return;
      case 'gradient-subtract':
        this.device.dispatch(
          'gradient-subtract',
          params,
          grids.pressure.read,
          grids.velocity.read,
          grids.velocity.write
        );
        grids.velocity.swap();
        return;
      case 'advect-velocity':
        this.device.dispatch(
          'advect',
          { ...params, dissipation: config.velocityDissipation },
          grids.velocity.read,
          grids.velocity.read,
          grids.velocity.write
        );
        grids.velocity.swap();
        return;
      case 'advect-dye':
        this.device.dispatch(
          'advect',
          { ...params, dissipation: config.dyeDissipation },
          grids.velocity.read,
          grids.dye.read,
          grids.dye.write
        );
        grids.dye.swap();
        return;
    }
  }

  public destroy(): void {
    if (!this.grids) {
      return;
    }
    const { velocity, diffusion, pressure, dye, divergence, curl } = this.grids;
    for (const grid of [
      velocity.read,
      velocity.write,
      diffusion.read,
      diffusion.write,
      pressure.read,
      pressure.write,
      dye.read,
      dye.write,
      divergence,
      curl,
    ]) {
      this.device.destroyGrid(grid);
    }
    this.grids = undefined;
  }

  /**
   * Implicit viscosity: Jacobi iterations of `(1 - a·∇²) v = v0`, starting
   * from `v0`, the velocity before the pass, which every iteration reads.
   * The last iteration writes the velocity itself.
   */
  private diffuse(
    grids: Grids<T>,
    params: KernelParams,
    iterations: number
  ): void {
    const { velocity, diffusion } = grids;
    for (let i = 0; i < iterations; i++) {
      const last = i === iterations - 1;
      const guess = i === 0 ? velocity.read : diffusion.read;
      const output = last ? velocity.write : diffusion.write;
      this.device.dispatch('diffuse', params, velocity.read, guess, output);
      if (!last) {
        diffusion.swap();
      }
    }
    velocity.swap();
  }

  /** Runs `kernel` from `pair.read` (and `b`) into `pair.write`, then swaps. */
  private runOn(
    pair: PingPong<T>,
    kernel: FluidKernel,
    params: KernelParams,
    b?: T
  ): void {
    this.device.dispatch(kernel, params, pair.read, b, pair.write);
    pair.swap();
  }

  private params(grids: Grids<T>, dt: number): KernelParams {
    return {
      texel: grids.simTexel,
      point: [0, 0],
      value: NO_VALUE,
      dt,
      aspect: grids.aspect,
      radius: 1,
      dissipation: 0,
      amount: 0,
    };
  }

  private required(): Grids<T> {
    if (!this.grids) {
      throw new Error(
        'The fluid grids are not allocated yet: call resize first'
      );
    }
    return this.grids;
  }
}
