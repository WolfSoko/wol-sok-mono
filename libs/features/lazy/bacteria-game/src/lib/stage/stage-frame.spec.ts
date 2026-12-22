import { type Provider, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type ArenaPainter,
  type ArenaViewComponent,
  PacedBlockSource,
} from '@wolsok/feat-bacteria-rendering';
import { GameStateService } from '../state/game-state.service';
import { isBigMap, LEVELS } from '@wolsok/feat-shared-bacteria-engine';
import { PlayerService } from '../state/player.service';
import * as layerSheet from '../gl-debug/layer-sheet';
import { FakeGameAccount } from '@wolsok/feat-bacteria-cloud/testing';
import { GameSettingsService } from '../settings.service';
import { GameAccount } from '@wolsok/feat-bacteria-cloud';
import { ArenaStage } from './arena-stage';
import { StageFrame } from './stage-frame';

describe('StageFrame', () => {
  let frame: StageFrame;
  let arenaView: {
    clearNext: jest.Mock;
    repaint: jest.Mock;
    canvas: () => HTMLCanvasElement;
  };

  function painter(): ArenaPainter & { setRenderScale: jest.Mock } {
    return {
      kind: 'canvas',
      setFloor: () => undefined,
      paint: () => undefined,
      showLastFrame: () => undefined,
      dispose: () => undefined,
      setRenderScale: jest.fn(),
    };
  }

  function startMatch(levelId: string): void {
    const service = TestBed.inject(GameStateService);
    service.setLevel(levelId);
    service.setMode('vs-computer');
    const { width, height } = TestBed.inject(ArenaStage).arena();
    service.setArenaSize(width, height);
    service.start();
  }

  afterEach(() => history.replaceState(null, '', '/'));

  beforeEach(() => setUp());

  /** The stage's frame, with the address as it stands - `?gldebug` is read now. */
  function setUp(providers: Provider[] = []): void {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [ArenaStage, StageFrame, ...providers],
    });
    const canvas = document.createElement('canvas');
    arenaView = {
      clearNext: jest.fn(),
      repaint: jest.fn(),
      canvas: () => canvas,
    };
    TestBed.inject(ArenaStage).bind({
      arenaView: signal(arenaView as unknown as ArenaViewComponent),
      ambienceCanvas: signal(undefined),
      minimapCanvas: signal(undefined),
      arenaFrame: () => undefined,
      thanos: () => {
        throw new Error('no effect in these specs');
      },
      declaring: signal(false),
    });
    frame = TestBed.inject(StageFrame);
  }

  describe('a new painter', () => {
    it('gets the war a simulation and the arena its size', () => {
      const use = jest.spyOn(TestBed.inject(PlayerService), 'useSimulations');
      const size = jest.spyOn(TestBed.inject(GameStateService), 'setArenaSize');

      frame.onPainterChange(painter());

      expect(use).toHaveBeenCalledWith(
        expect.objectContaining({
          plays: expect.any(Function),
          offers: expect.any(Function),
        })
      );
      const { width, height } = TestBed.inject(ArenaStage).arena();
      expect(size).toHaveBeenCalledWith(width, height);
      expect(arenaView.repaint).toHaveBeenCalled();
    });

    it('starts at every pixel', () => {
      const built = painter();

      frame.onPainterChange(built);

      expect(built.setRenderScale).toHaveBeenCalledWith(1);
    });

    it('lets the GPU simulation go with the painter before it', () => {
      const use = jest.spyOn(TestBed.inject(PlayerService), 'useSimulations');

      frame.onPainterChange(null);

      expect(use).toHaveBeenCalledWith(null);
    });
  });

  describe('the camera', () => {
    it('follows the one human over a big map', () => {
      const big = LEVELS.find((level) => isBigMap(level.id));
      expect(big).toBeDefined();
      startMatch(big?.id ?? '');
      frame.onPainterChange(painter());

      expect(frame.zooms()).toBe(true);
    });

    it('stays out of the way on a base map', () => {
      const base = LEVELS.find((level) => !isBigMap(level.id));
      startMatch(base?.id ?? '');
      frame.onPainterChange(painter());

      expect(frame.zooms()).toBe(false);
    });
  });

  describe('the paced block counts', () => {
    /** Well past the cadence of the paced reads (`BLOCK_READ_MS`, 100 ms). */
    const PAST_THE_CADENCE_MS = 1000;
    let now: number;

    // The page's clock is pinned, so no real time passing between two reads
    // decides whether the simulation is read once more - a loaded CI agent
    // took longer than the cadence. The paced reader looks the clock up on
    // every read; the stage is set up again after the pin only as a
    // precaution, should a reader ever take the clock as it is built.
    beforeEach(() => {
      now = 1000;
      jest.spyOn(performance, 'now').mockImplementation(() => now);
      TestBed.resetTestingModule();
      setUp();
    });

    afterEach(() => jest.restoreAllMocks());

    it('hands the fronts one paced read of the block counts, shared with the minimap', () => {
      startMatch(LEVELS[0].id);
      frame.onPainterChange(painter());
      const simulation = TestBed.inject(PlayerService).getSimulation();
      const counted = jest.spyOn(simulation, 'blockCounts');

      const blockReads = frame.scene.content(1).blockSource;
      expect(blockReads).toBeInstanceOf(PacedBlockSource);
      expect((blockReads as PacedBlockSource).source).toBe(simulation);
      // The next frame reads through the same pacing - as the minimap does.
      expect(frame.scene.content(1).blockSource).toBe(blockReads);

      blockReads?.blockCounts();
      blockReads?.blockCounts();
      expect(counted).toHaveBeenCalledTimes(1);

      // The pinned clock, not the real one, paces the reads.
      now += PAST_THE_CADENCE_MS;
      blockReads?.blockCounts();
      expect(counted).toHaveBeenCalledTimes(2);
    });
  });

  it('readies the arena for a fresh match', () => {
    frame.newMatch();

    expect(arenaView.clearNext).toHaveBeenCalled();
  });

  it('paints the whole base map, and tags the canvas with what runs the war', () => {
    startMatch(LEVELS[0].id);
    frame.onPainterChange(painter());

    const content = frame.scene.content(1);

    expect(content.ambience).toBeNull();
    expect(arenaView.canvas().dataset['simulation']).toBe(
      TestBed.inject(PlayerService).getSimulation().variant
    );
    expect(frame.scene.view?.()).toEqual({
      x: 0,
      y: 0,
      ...TestBed.inject(ArenaStage).arena(),
    });
  });
  it("hands the painter the device's look for the fronts", () => {
    startMatch(LEVELS[0].id);
    frame.onPainterChange(painter());
    expect(frame.scene.content(1).frontLook).toBe('surge');

    TestBed.inject(GameSettingsService).set('frontLook', 'sharp');

    expect(frame.scene.content(1).frontLook).toBe('sharp');
  });

  describe('the GL diagnostic', () => {
    const LAYERS = [
      { label: 'trail', width: 2, height: 1, pixels: new Uint8Array(8) },
    ];

    function diagnosable() {
      const diagnostics = {
        renderer: 'Adreno (TM) 740',
        errors: jest.fn(() => []),
        captureLayers: jest.fn(() => LAYERS),
        stop: jest.fn(),
      };
      return {
        diagnostics,
        painter: { ...painter(), diagnose: jest.fn(() => diagnostics) },
      };
    }

    /** The stage set up again, with `?gldebug` in the address. */
    function debugging(): void {
      history.replaceState(null, '', '/?gldebug');
      TestBed.resetTestingModule();
      setUp();
    }

    it('leaves the painter alone without ?gldebug', () => {
      const { painter } = diagnosable();

      frame.onPainterChange(painter);

      expect(painter.diagnose).not.toHaveBeenCalled();
      expect(frame.hudGl()).toBeNull();
    });

    it('diagnoses the painter with ?gldebug and shows its renderer', () => {
      debugging();
      const { painter } = diagnosable();

      frame.onPainterChange(painter);

      expect(painter.diagnose).toHaveBeenCalledTimes(1);
      expect(frame.hudGl()).toEqual({
        renderer: 'Adreno (TM) 740',
        errors: [],
      });
    });

    /** The stage set up again, for the owner. */
    function asOwner(): FakeGameAccount {
      const account = new FakeGameAccount('guest');
      account.owner.set(true);
      TestBed.resetTestingModule();
      setUp([{ provide: GameAccount, useValue: account }]);
      return account;
    }

    it("diagnoses the painter once the owner's switch is on, and stops when it goes off", () => {
      asOwner();
      const { painter, diagnostics } = diagnosable();
      frame.onPainterChange(painter);
      const settings = TestBed.inject(GameSettingsService);
      expect(painter.diagnose).not.toHaveBeenCalled();

      settings.set('glDebug', true);
      TestBed.tick();
      expect(painter.diagnose).toHaveBeenCalledTimes(1);
      expect(frame.hudGl()).not.toBeNull();

      settings.set('glDebug', false);
      TestBed.tick();
      expect(diagnostics.stop).toHaveBeenCalledTimes(1);
      expect(frame.hudGl()).toBeNull();
    });

    it('stops the diagnostic when the owner signs out', () => {
      const account = asOwner();
      const { painter, diagnostics } = diagnosable();
      frame.onPainterChange(painter);
      TestBed.inject(GameSettingsService).set('glDebug', true);
      TestBed.tick();

      account.owner.set(false);
      TestBed.tick();

      expect(diagnostics.stop).toHaveBeenCalledTimes(1);
      expect(frame.hudGl()).toBeNull();
      expect(frame.showsBreakdown()).toBe(false);
    });

    it("saves the painter's layers as a sheet", () => {
      debugging();
      const { painter, diagnostics } = diagnosable();
      frame.onPainterChange(painter);
      const download = jest
        .spyOn(layerSheet, 'downloadLayerSheet')
        .mockImplementation(() => undefined);

      frame.saveGlLayers();

      expect(diagnostics.captureLayers).toHaveBeenCalledTimes(1);
      expect(download).toHaveBeenCalledWith(LAYERS);
    });
  });
});
