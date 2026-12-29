import {
  BacteriaSimulation,
  type PlayerColorArray,
  type PlayerSpawn,
  type SimulationFactory,
} from '@wolsok/feat-shared-bacteria-engine';
import { intSimulation } from '@wolsok/feat-shared-bacteria-engine/gpu';

const ORANGE: PlayerColorArray = [255, 100, 20, 255];
const BLUE: PlayerColorArray = [0, 100, 230, 255];

/** Two seats side by side, the second a human or the computer. */
export function spawns(versusComputer: boolean): PlayerSpawn[] {
  return [
    { x: 80, y: 70, color: ORANGE, name: 'You', isBot: false },
    { x: 240, y: 70, color: BLUE, name: 'Computer', isBot: versusComputer },
  ];
}

/** A deterministic GPU simulation, as far as the game can tell. */
export const gpuInt: SimulationFactory = (balance, random, seed) => {
  const simulation = intSimulation(balance, random, seed);
  Object.defineProperty(simulation, 'variant', { value: 'gpu-int' });
  return simulation;
};
/** The float GPU simulation, as far as the game can tell. */
export const gpuFloat: SimulationFactory = (balance, random) => {
  const simulation = new BacteriaSimulation(balance, random);
  Object.defineProperty(simulation, 'variant', { value: 'gpu-float' });
  return simulation;
};
