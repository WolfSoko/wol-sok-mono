import { BlockCounts, gameBalance } from '@wolsok/feat-shared-bacteria-engine';
import type { ArenaFrame, PaintedColony } from './arena-painter';
import { ArenaRenderer } from './arena-renderer';
import { arenaTheme } from './arena-theme';
import { CanvasArenaPainter } from './canvas-arena-painter';
import { MarkLayer } from './weapon-fx';

const WIDTH = 40;
const HEIGHT = 24;
const CELL_SIZE = 8;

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

/** Orange left, blue right, `orange` and `blue` in the middle column. */
function sideBySide(orange: number, blue: number): BlockCounts {
  const blocksX = WIDTH / CELL_SIZE;
  const blocksY = HEIGHT / CELL_SIZE;
  const counts = [
    new Uint32Array(blocksX * blocksY),
    new Uint32Array(blocksX * blocksY),
  ];
  for (let block = 0; block < blocksX * blocksY; block++) {
    const bx = block % blocksX;
    counts[0][block] = bx < 2 ? 20 : bx === 2 ? orange : 0;
    counts[1][block] = bx > 2 ? 20 : bx === 2 ? blue : 0;
  }
  return { blocksX, blocksY, cellSize: CELL_SIZE, counts };
}

/**
 * One war's block counts, handed on as a simulation does: the same source
 * frame after frame - another source is another match.
 */
const war = {
  counts: null as BlockCounts | null,
  blockCounts(): BlockCounts | null {
    return this.counts;
  },
  showing(counts: BlockCounts | null) {
    this.counts = counts;
    return this;
  },
};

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
      painter.paint(frame(sideBySide(orange, 30 - orange), tick / 30));
    }

    // The ground marks, the fronts, the weapons over the colonies, their light.
    expect(drawn).toHaveLength(4);
    const fronts = drawn[1];
    expect(fronts.light).toBe(false);
    expect(fronts.kinds).toContain('glow');
    expect(fronts.kinds).toContain('ellipse');
  });
});
