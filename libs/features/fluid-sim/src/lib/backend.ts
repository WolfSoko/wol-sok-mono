import { FluidConfig } from './config';
import { GridSize } from './grid';
import { Splat } from './splats';
import { FluidPass } from './step-plan';

export type FluidBackendKind = 'webgpu' | 'webgl2';

/** Which backend to use: `auto` tries WebGPU first, then WebGL2. */
export type FluidBackendPreference = 'auto' | FluidBackendKind;

export const FLUID_BACKEND_PREFERENCES: readonly FluidBackendPreference[] = [
  'auto',
  'webgpu',
  'webgl2',
];

/** The sizes a frame works at. */
export interface FluidSizes {
  /** the canvas' drawing buffer, in pixels */
  readonly canvas: GridSize;
  /** the velocity, pressure and curl grids */
  readonly sim: GridSize;
  /** the dye grid */
  readonly dye: GridSize;
}

/** What a frame of one pass needs to know besides the config. */
export interface PassContext {
  readonly dt: number;
  readonly config: FluidConfig;
}

/**
 * A GPU implementation of the simulation's passes. The simulation decides
 * what runs when; a backend only knows how.
 */
export interface FluidBackend {
  readonly kind: FluidBackendKind;
  /** (Re)allocates the grids; the fluid starts empty. */
  resize(sizes: FluidSizes): void;
  /** Adds velocity and dye around a point. */
  splat(splat: Splat): void;
  /** Runs `pass` `iterations` times in a row. */
  runPass(pass: FluidPass, iterations: number, context: PassContext): void;
  /** Draws the dye onto the canvas. */
  render(config: FluidConfig): void;
  /** Sends the frame's work to the GPU, where a backend batches it. */
  flush(): void;
  /** Frees every GPU resource; the backend is unusable afterwards. */
  destroy(): void;
}

/** Creates a backend on `canvas`, or rejects where the browser lacks it. */
export type FluidBackendFactory = (
  canvas: HTMLCanvasElement,
  onLost: (error: Error) => void
) => Promise<FluidBackend>;

/** Neither backend runs in this browser. */
export class FluidUnsupportedError extends Error {
  public constructor(public readonly causes: readonly Error[]) {
    super(
      `Neither WebGPU nor WebGL2 with float textures runs here: ${causes.map((cause) => cause.message).join('; ')}`
    );
    this.name = 'FluidUnsupportedError';
  }
}

/** The backends to try for `preference`, in order. */
export function backendOrder(
  preference: FluidBackendPreference
): readonly FluidBackendKind[] {
  return preference === 'auto' ? ['webgpu', 'webgl2'] : [preference];
}

/** Human name of a backend, for badges and messages. */
export function backendLabel(kind: FluidBackendKind): string {
  return kind === 'webgpu' ? 'WebGPU' : 'WebGL2';
}
