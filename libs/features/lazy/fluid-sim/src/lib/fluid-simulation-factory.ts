import { InjectionToken } from '@angular/core';
import {
  createFluidSimulation,
  CreateFluidSimulationOptions,
  FluidSimulation,
} from '@wolsok/feat-shared-fluid-sim';

/** The part of a running simulation the page drives. */
export type FluidSimulationHandle = Pick<
  FluidSimulation,
  | 'backendKind'
  | 'updateConfig'
  | 'start'
  | 'stop'
  | 'destroy'
  | 'randomSplats'
  | 'addSplat'
  | 'burst'
>;

export type FluidSimulationFactory = (
  canvas: HTMLCanvasElement,
  options: CreateFluidSimulationOptions
) => Promise<FluidSimulationHandle>;

/** Creates the simulation on a canvas; the core's by default, a fake in specs. */
export const FLUID_SIMULATION_FACTORY =
  new InjectionToken<FluidSimulationFactory>('FLUID_SIMULATION_FACTORY', {
    factory: () => createFluidSimulation,
  });
