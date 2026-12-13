import {
  backendOrder,
  FluidBackend,
  FluidBackendFactory,
  FluidBackendKind,
  FluidBackendPreference,
  FluidUnsupportedError,
} from './backend';
import { FluidSimulation, FluidSimulationOptions } from './fluid-simulation';
import { createWebGl2Backend } from './webgl2/webgl2-backend';
import { createWebGpuBackend } from './webgpu/webgpu-backend';

export const FLUID_BACKEND_FACTORIES: Readonly<
  Record<FluidBackendKind, FluidBackendFactory>
> = {
  webgpu: createWebGpuBackend,
  webgl2: createWebGl2Backend,
};

export interface CreateFluidSimulationOptions extends FluidSimulationOptions {
  /** `auto` (the default) tries WebGPU first, then WebGL2. */
  readonly backend?: FluidBackendPreference;
  /** The backends to create; the real ones where left out. */
  readonly factories?: Readonly<Record<FluidBackendKind, FluidBackendFactory>>;
}

/**
 * A fluid simulation on `canvas`, on the first backend of the preference
 * that runs here. Rejects with {@link FluidUnsupportedError} when none
 * does. It does not start by itself: call `start()`.
 *
 * A canvas keeps the first kind of context it gave out, so a simulation
 * on another backend needs a new canvas.
 */
export async function createFluidSimulation(
  canvas: HTMLCanvasElement,
  options: CreateFluidSimulationOptions = {}
): Promise<FluidSimulation> {
  const factories = options.factories ?? FLUID_BACKEND_FACTORIES;
  const causes: Error[] = [];
  for (const kind of backendOrder(options.backend ?? 'auto')) {
    let simulation: FluidSimulation | undefined;
    let lostEarly: Error | undefined;
    let backend: FluidBackend;
    try {
      backend = await factories[kind](canvas, (error) => {
        if (simulation) {
          simulation.fail(error);
        } else {
          lostEarly ??= error;
        }
      });
    } catch (error) {
      causes.push(error instanceof Error ? error : new Error(String(error)));
      continue;
    }
    // A device lost before its backend resolved: the canvas already gave
    // that backend its context, so no other backend can take it over.
    // Reject with the loss itself; a restart on a new canvas may succeed.
    if (lostEarly) {
      try {
        backend.destroy();
      } catch {
        // the loss is the cause to report, not what its clean-up ran into
      }
      throw lostEarly;
    }
    simulation = new FluidSimulation(canvas, backend, options);
    return simulation;
  }
  throw new FluidUnsupportedError(causes);
}
