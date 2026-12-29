import { TestBed } from '@angular/core/testing';
import {
  BacteriaSimulation,
  MatchPlan,
  planMatch,
} from '@wolsok/feat-shared-bacteria-engine';
import {
  chooseSimulation,
  type GpuSimulationOptions,
} from '@wolsok/feat-bacteria-rendering';
import { gpuFloat, gpuInt, spawns } from '../../testing/match-stubs';
import { GameState, GameStateStore } from '../state/game.states';
import { PlayerService } from '../state/player.service';
import { PlayerStore } from '../state/player.store';
import { Lockstep } from './lockstep';

const WIDTH = 320;
const HEIGHT = 140;

describe('PlayerService online', () => {
  let service: PlayerService;
  let playerStore: PlayerStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    service = TestBed.inject(PlayerService);
    playerStore = TestBed.inject(PlayerStore);
    TestBed.inject(GameStateStore).update({
      width: WIDTH,
      height: HEIGHT,
      currentState: GameState.RUNNING,
    });
  });

  it('plays an online match on the ruleset both devices agreed on', () => {
    service.useSimulations({
      gpu: { int: gpuInt, float: gpuFloat },
      plays: () => 'gpu-float',
      offers: () => ['cpu', 'gpu-int'],
    });
    const lockstep = new Lockstep(0, () => undefined);

    service.init(spawns(false), { lockstep, ruleset: 'gpu-int' });
    expect(service.getSimulation().variant).toBe('gpu-int');

    service.init(spawns(false), { lockstep, ruleset: 'cpu' });
    expect(service.getSimulation()).toBeInstanceOf(BacteriaSimulation);
  });

  it('keeps an agreed gpu-int match on the GPU when the toggle flips after the hello', () => {
    let toggle = true;
    const asked: GpuSimulationOptions[] = [];
    service.useSimulations(
      chooseSimulation({
        deterministic: () => toggle,
        gpu: (balance, random, options) => {
          asked.push(options);
          return gpuInt(balance, random, options.matchSeed ?? 0);
        },
        gpuTrusted: () => true,
      })
    );
    // What this device offered at the hello.
    expect(service.rulesetOffers()).toEqual(['cpu', 'gpu-int']);

    // Remote Config switches the deterministic simulation off meanwhile.
    toggle = false;
    service.init(spawns(false), {
      lockstep: new Lockstep(0, () => undefined),
      ruleset: 'gpu-int',
    });

    expect(service.getSimulation().variant).toBe('gpu-int');
    expect(asked.at(-1)?.deterministic).toBe(true);
  });

  it('plays the CPU ruleset online when nothing was agreed', () => {
    service.useSimulations({
      gpu: { int: gpuInt },
      plays: () => 'gpu-int',
      offers: () => ['cpu', 'gpu-int'],
    });

    service.init(spawns(false), {
      lockstep: new Lockstep(0, () => undefined),
    });

    expect(service.getSimulation()).toBeInstanceOf(BacteriaSimulation);
  });

  // Even a plan that carries loadouts - which online never does.
  const plan: MatchPlan = {
    levelId: 'meltdown',
    mode: 'vs-computer',
    difficulty: 'normal',
    colors: ['orange', 'blue'],
    headStart: 0,
    width: WIDTH,
    height: HEIGHT,
    seed: 7,
    loadouts: [
      { genes: {}, weapon: 'toxin-bomb' },
      { genes: {}, weapon: 'cryo-pulse' },
    ],
  };

  it('spawns every seat unarmed, whatever the plan carries', () => {
    const lockstep = new Lockstep(0, () => undefined);
    const { spawns } = planMatch(plan, null, {
      seat: 0,
      drivers: lockstep.drivers(),
    });

    service.init(spawns, { lockstep });

    expect(playerStore.entities().map(({ weapon }) => weapon)).toEqual([
      null,
      null,
    ]);
  });

  it('fires no weapon, even from an armed seat: the lockstep plays them all', () => {
    const lockstep = new Lockstep(0, () => undefined);
    service.init(
      spawns(false).map((spawn) => ({ ...spawn, weapon: 'toxin-bomb' })),
      {
        arena: { width: WIDTH, height: HEIGHT },
        ghosts: lockstep.drivers(),
        lockstep,
      }
    );

    service.fireWeapon(0);

    expect(playerStore.entities()[0].weaponsFired).toBe(0);
  });
});
