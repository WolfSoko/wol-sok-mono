import { BlockCounts, gameBalance } from '@wolsok/feat-shared-bacteria-engine';
import type { ArenaFrame, PaintedColony } from './arena-painter';
import { ArenaRenderer } from './arena-renderer';
import { arenaTheme } from './arena-theme';
import { CanvasArenaPainter } from './canvas-arena-painter';
import { aWar, sideBySide } from './testing/fronts';
import { MarkLayer } from './weapon-fx';

const WIDTH = 40;
const HEIGHT = 24;

/**
 * A 2D context that takes every call and draws nothing - jsdom has no
 * canvas. Gradients and patterns come back as stubs of their own.
 */
function fakeContext(): CanvasRenderingContext2D {
  const gradient = { addColorStop: jest.fn() };
  const calls = new Map<PropertyKey, jest.Mock>();
  const state: Record<PropertyKey, unknown> = {
    canvas: { width: WIDTH * 2, height: HEIGHT * 2 },
  };
  return new Proxy(state, {
    get: (target, key) => {
      if (key in target) {
        return target[key];
      }
      let call = calls.get(key);
      if (call === undefined) {
        call = jest.fn(() => gradient);
        calls.set(key, call);
      }
      return call;
    },
    set: (target, key, value) => {
      target[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

/** A colony of the CPU simulation without bacteria, in a colour of its own. */
function colony(color: number[]): PaintedColony {
  return {
    kind: 'cells',
    look: 'pixel',
    color,
    boostTarget: null,
    cells: { x: [], y: [], energy: [], length: 0 },
  } as unknown as PaintedColony;
}

/** Orange (the first colony) holds the left, blue the right. */
const war = aWar();

function frame(blockCounts: BlockCounts, timeSec: number): ArenaFrame {
  return {
    clear: false,
    deltaTimeSec: 1 / 30,
    timeSec,
    view: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
    walls: [],
    dynamicWalls: [],
    colonies: [colony([255, 140, 0, 255]), colony([40, 120, 255, 255])],
    reducedMotion: false,
    nutrients: [],
    balance: gameBalance,
    cursors: [],
    weaponFires: [],
    weaponEffects: [],
    seatColors: new Map(),
    particleBudget: 170,
    blockSource: war.showing(blockCounts),
  };
}

describe('CanvasArenaPainter', () => {
  afterEach(() => jest.restoreAllMocks());

  it('draws the winning side at a moving front over the colonies', () => {
    const drawn: { kinds: string[]; light: boolean }[] = [];
    jest
      .spyOn(ArenaRenderer.prototype, 'drawWeaponMarks')
      .mockImplementation((_, layer: MarkLayer, light) => {
        const kinds = Array.from(
          { length: layer.count },
          (_, i) => layer.at(i).kind
        );
        drawn.push({ kinds, light });
      });
    const painter = new CanvasArenaPainter(fakeContext(), WIDTH, HEIGHT, 2, 1);
    painter.setFloor(arenaTheme('petri-dish'), []);

    for (let tick = 0; tick < 60; tick++) {
      const orange = tick < 30 ? 15 : Math.min(28, 15 + (tick - 30));
      drawn.length = 0;
      // A frame a thirtieth of a second on: two ticks of the war.
      painter.paint(
        frame(sideBySide(orange, 30 - orange, undefined, tick * 2), tick / 30)
      );
    }

    // The ground marks, the fronts, the weapons over the colonies, their light.
    expect(drawn).toHaveLength(4);
    const fronts = drawn[1];
    expect(fronts.light).toBe(false);
    expect(fronts.kinds).toContain('glow');
    expect(fronts.kinds).toContain('surge');
  });
});
