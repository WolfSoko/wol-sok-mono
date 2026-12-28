import { BlockCounts, gameBalance } from '@wolsok/feat-shared-bacteria-engine';
import type { ArenaFrame, PaintedColony } from '../arena-painter';
import { arenaTheme } from '../arena-theme';
import { fakeGl, glConstant } from '../../gl/testing/fake-gl';
import { uniformCalls } from '../../gl/testing/uniforms';
import { aWar, sideBySide } from '../testing/fronts';
import { GlArenaPainter } from './gl-arena-painter';

/** A GL painter of a 32×16 arena on a fake WebGL2 context, twice as many pixels. */
function painterOnFakeContext(width = 32, height = 16) {
  const fake = fakeGl();
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  jest
    .spyOn(canvas, 'getContext')
    .mockReturnValue(fake.gl as unknown as RenderingContext);
  const painter = GlArenaPainter.create(canvas, width, height, 2, 1);
  if (painter == null) {
    throw new Error('No painter on the fake context');
  }
  return { fake, canvas, painter };
}

describe('GlArenaPainter', () => {
  const DITHER = glConstant('DITHER');

  it('paints without dithering, so the trail and the targets hold what was drawn', () => {
    const { fake, painter } = painterOnFakeContext();

    expect(painter).not.toBeNull();
    expect(fake.callsOf('disable', DITHER)).toBe(1);
  });

  it('switches dithering off again in a restored context', () => {
    const { fake, canvas } = painterOnFakeContext();

    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));

    expect(fake.callsOf('disable', DITHER)).toBe(2);
  });
});

describe('GlArenaPainter diagnostic', () => {
  const WIDTH = 32;
  const HEIGHT = 16;

  function painted() {
    const { fake, painter } = painterOnFakeContext(WIDTH, HEIGHT);
    painter.setFloor(arenaTheme('petri-dish'), []);
    return { fake, painter };
  }

  /** A colony drawn out of the GPU simulation's state. */
  const GPU_COLONY = {
    kind: 'state',
    look: 'slime',
    color: [255, 140, 0, 255],
    boostTarget: null,
    state: {},
    effects: {},
    owner: 1,
    bounds: { minX: 4, minY: 4, maxX: 10, maxY: 8 },
  } as unknown as PaintedColony;

  function frame(colonies: readonly PaintedColony[] = []): ArenaFrame {
    return {
      clear: false,
      deltaTimeSec: 1 / 60,
      timeSec: 1,
      view: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
      walls: [],
      dynamicWalls: [],
      colonies,
      reducedMotion: false,
      nutrients: [],
      balance: gameBalance,
      cursors: [],
      weaponFires: [],
      weaponEffects: [],
      seatColors: new Map(),
      particleBudget: 0,
    };
  }

  it('never asks for GL errors while nobody diagnoses the painter', () => {
    const { fake, painter } = painted();

    painter.paint(frame([GPU_COLONY]));
    painter.showLastFrame();

    expect(fake.callsOf('getError')).toBe(0);
  });

  it('counts an error under the pass that raised it', () => {
    const { fake, painter } = painted();
    const diagnostics = painter.diagnose();
    // The floor's opacity is the first float uniform of a frame without colonies.
    fake.failOn('uniform1f', glConstant('INVALID_OPERATION'));

    painter.paint(frame());

    expect(diagnostics.errors()).toEqual([
      { pass: 'floor', error: 'INVALID_OPERATION', count: 1 },
    ]);
    expect(diagnostics.renderer).toBe('fake renderer');
  });

  /** The boxes set as `uBox`, in clip space, in the order they were set. */
  function boxesOf(fake: ReturnType<typeof painted>['fake']): number[][] {
    return (fake.calls.get('uniform4f') ?? [])
      .filter(([location]) => (location as { name: string }).name === 'uBox')
      .map(([, ...box]) => box as number[]);
  }

  it('draws the colony and its glow onto the frame as quads of their box, never scissored', () => {
    const { fake, painter } = painted();
    const SCISSOR_TEST = glConstant('SCISSOR_TEST');
    const scissoredBefore = fake.callsOf('enable', SCISSOR_TEST);

    painter.paint(frame([GPU_COLONY]));

    // Only the colony's passes on the arena grid are scissored.
    expect(fake.callsOf('enable', SCISSOR_TEST) - scissoredBefore).toBe(1);
    const [colony, glow] = boxesOf(fake);
    // Cells 4 to 10 and 4 to 8 of 32×16, on 64×32 pixels, row 0 at the bottom.
    const cells = [-0.75, -0.125, -0.3125, 0.5];
    expect(colony[0]).toBeLessThanOrEqual(cells[0]);
    expect(colony[1]).toBeLessThanOrEqual(cells[1]);
    expect(colony[2]).toBeGreaterThanOrEqual(cells[2]);
    expect(colony[3]).toBeGreaterThanOrEqual(cells[3]);
    expect(colony).not.toEqual([-1, -1, 1, 1]);
    // The glow reaches 4 cells out: cells 0 to 15 and 0 to 13.
    expect(glow).toEqual([-1, -0.625, -0.0625, 1]);
  });

  it('draws the glow only for a player who did not ask for less motion', () => {
    const { fake, painter } = painted();

    painter.paint({ ...frame([GPU_COLONY]), reducedMotion: true });
    expect(boxesOf(fake)).toHaveLength(1);

    painter.paint(frame([GPU_COLONY]));
    expect(boxesOf(fake)).toHaveLength(3);
  });

  it('shades a colony with the weapon acting on it', () => {
    const { fake, painter } = painted();
    const shield = {
      weapon: 'biofilm-shield',
      owner: 1,
      x: 7,
      y: 6,
      radius: 5,
      remainingSec: 2,
      durationSec: 4,
    } as const;

    painter.paint({
      ...frame([GPU_COLONY]),
      weaponEffects: [shield],
      seatColors: new Map([[1, GPU_COLONY.color]]),
    });

    expect(uniformCalls(fake, 'uniform1i', 'uTintCount')).toEqual([[1]]);
  });

  it('draws no glow for colonies all out of view', () => {
    const { fake, painter } = painted();
    const view = { x: 24, y: 0, width: 8, height: 4 };
    const drawsOf = (painting: ArenaFrame) => {
      const before = fake.callsOf('drawArrays');
      painter.paint(painting);
      return fake.callsOf('drawArrays') - before;
    };

    const withoutColonies = drawsOf({ ...frame(), view });

    expect(drawsOf({ ...frame([GPU_COLONY]), view })).toBe(withoutColonies);
    expect(boxesOf(fake)).toEqual([]);
  });

  it('asks for no GL errors once the diagnostic is stopped', () => {
    const { fake, painter } = painted();
    painter.diagnose().stop();
    const asked = fake.callsOf('getError');

    painter.paint(frame([GPU_COLONY]));

    expect(fake.callsOf('getError')).toBe(asked);
  });

  it('captures nothing of a lost context, and no colony of it once restored', () => {
    const { fake, canvas, painter } = painterOnFakeContext(WIDTH, HEIGHT);
    painter.setFloor(arenaTheme('petri-dish'), []);
    painter.paint(frame([GPU_COLONY]));
    const diagnostics = painter.diagnose();

    canvas.dispatchEvent(new Event('webglcontextlost'));
    expect(diagnostics.captureLayers()).toEqual([]);

    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(diagnostics.captureLayers().map(({ label }) => label)).toEqual([
      'trail',
    ]);
    expect(fake.callsOf('getError')).toBeGreaterThan(0);
  });

  it("captures the trail, the glow and each colony's cells and density", () => {
    const { painter } = painted();
    painter.paint(frame([GPU_COLONY]));

    const layers = painter.diagnose().captureLayers();

    expect(
      layers.map(({ label, width, height, pixels }) => ({
        label,
        width,
        height,
        bytes: pixels.length,
      }))
    ).toEqual([
      { label: 'trail', width: 64, height: 32, bytes: 64 * 32 * 4 },
      { label: 'glow', width: 32, height: 16, bytes: 32 * 16 * 4 },
      { label: 'colony 1 cells', width: 32, height: 16, bytes: 32 * 16 * 4 },
      { label: 'colony 1 density', width: 32, height: 16, bytes: 32 * 16 * 4 },
    ]);
  });
});

describe('GlArenaPainter trail', () => {
  const WIDTH = 32;
  const HEIGHT = 16;
  const FRAMEBUFFER = glConstant('FRAMEBUFFER');
  const DRAW_FRAMEBUFFER = glConstant('DRAW_FRAMEBUFFER');
  const TEXTURE0 = glConstant('TEXTURE0');
  const BLEND = glConstant('BLEND');
  const TRACKED = [
    'activeTexture',
    'bindTexture',
    'bindFramebuffer',
    'framebufferTexture2D',
    'invalidateFramebuffer',
    'enable',
    'disable',
    'drawArrays',
    'drawArraysInstanced',
  ];

  /** One draw call and the GL state it ran with. */
  interface Draw {
    framebuffer: unknown;
    /** The texture bound to each unit's TEXTURE_2D. */
    units: ReadonlyMap<number, unknown>;
    blend: boolean;
  }

  /** What the painter's calls did, replayed in the order they were made. */
  interface Replay {
    draws: Draw[];
    /** The framebuffer bound when each frame target was invalidated. */
    frameTargets: unknown[];
    /** Each framebuffer's colour texture. */
    textureOf: ReadonlyMap<unknown, unknown>;
    /** How many draws had run when each frame target was invalidated. */
    frameStarts: number[];
  }

  function replay(fake: ReturnType<typeof fakeGl>): Replay {
    const methods = fake.gl as unknown as Record<string, jest.Mock>;
    const timeline = TRACKED.flatMap((name) =>
      methods[name].mock.calls.map((args, index) => ({
        name,
        args,
        order: methods[name].mock.invocationCallOrder[index],
      }))
    ).sort((a, b) => a.order - b.order);
    const units = new Map<number, unknown>();
    const textureOf = new Map<unknown, unknown>();
    const draws: Draw[] = [];
    const frameTargets: unknown[] = [];
    const frameStarts: number[] = [];
    let unit = 0;
    let framebuffer: unknown = null;
    let blend = false;
    for (const { name, args } of timeline) {
      switch (name) {
        case 'activeTexture':
          unit = (args[0] as number) - TEXTURE0;
          break;
        case 'bindTexture':
          units.set(unit, args[1]);
          break;
        case 'bindFramebuffer':
          if (args[0] === FRAMEBUFFER || args[0] === DRAW_FRAMEBUFFER) {
            framebuffer = args[1];
          }
          break;
        case 'framebufferTexture2D':
          textureOf.set(framebuffer, args[3]);
          break;
        case 'invalidateFramebuffer':
          frameTargets.push(framebuffer);
          frameStarts.push(draws.length);
          break;
        case 'enable':
        case 'disable':
          if (args[0] === BLEND) {
            blend = name === 'enable';
          }
          break;
        default:
          draws.push({ framebuffer, units: new Map(units), blend });
      }
    }
    return { draws, frameTargets, textureOf, frameStarts };
  }

  function frame(): ArenaFrame {
    return {
      clear: false,
      deltaTimeSec: 1 / 60,
      timeSec: 1,
      view: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
      walls: [],
      dynamicWalls: [],
      colonies: [],
      reducedMotion: false,
      nutrients: [],
      balance: gameBalance,
      cursors: [],
      weaponFires: [],
      weaponEffects: [],
      seatColors: new Map(),
      particleBudget: 0,
    };
  }

  function painted() {
    const painting = painterOnFakeContext(WIDTH, HEIGHT);
    painting.painter.setFloor(arenaTheme('petri-dish'), []);
    return painting;
  }

  /** The textures bound to any unit during a draw into a frame target. */
  function sampledWhileDrawnInto({ draws, frameTargets, textureOf }: Replay) {
    const targets = new Set(frameTargets);
    return draws.filter(
      ({ framebuffer, units }) =>
        targets.has(framebuffer) &&
        [...units.values()].includes(textureOf.get(framebuffer))
    );
  }

  it('builds each frame in the other of two targets, laying the floor over the last one unblended', () => {
    const { fake, painter } = painted();

    painter.paint(frame());
    painter.paint(frame());
    painter.paint(frame());

    const { draws, frameTargets, frameStarts, textureOf } = replay(fake);
    expect(frameTargets).toHaveLength(3);
    const [first, second, third] = frameTargets;
    expect(second).not.toBe(first);
    expect(third).toBe(first);
    // The floor is the first draw of a frame: it writes the whole target
    // from the last frame's texture rather than blending over what is kept.
    const floor = draws[frameStarts[2]];
    expect(floor.framebuffer).toBe(third);
    expect(floor.blend).toBe(false);
    expect([...floor.units.values()]).toContain(textureOf.get(second));
  });

  it('leaves a trail but on a first frame, a new floor, a cleared one and a restored context', () => {
    const { fake, canvas, painter } = painted();
    const paintedAlpha = (painting = frame()) => {
      painter.paint(painting);
      return uniformCalls(fake, 'uniform1f', 'uAlpha').at(-1)?.[0];
    };

    expect(paintedAlpha()).toBe(1);
    expect(paintedAlpha()).toBe(0.7);
    painter.setFloor(arenaTheme('leviathan'), []);
    expect(paintedAlpha()).toBe(1);
    expect(paintedAlpha()).toBe(0.7);
    expect(paintedAlpha({ ...frame(), clear: true })).toBe(1);
    expect(paintedAlpha()).toBe(0.7);
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(paintedAlpha()).toBe(1);
  });

  it('builds the frames at the render scale and shows them on all of the canvas', () => {
    const { fake, painter } = painted();
    painter.paint(frame());

    painter.setRenderScale(0.5);
    expect(fake.calls.get('blitFramebuffer')?.[0].slice(0, 8)).toEqual([
      0, 0, 64, 32, 0, 0, 32, 16,
    ]);
    painter.paint({ ...frame(), view: { x: 0, y: 0, width: 16, height: 8 } });

    // The frame's target, then the canvas.
    expect(fake.calls.get('viewport')?.slice(-2)).toEqual([
      [0, 0, 32, 16],
      [0, 0, 64, 32],
    ]);
  });

  it('captures the frame it built last', () => {
    const { fake, painter } = painted();
    painter.paint(frame());
    const { frameTargets } = replay(fake);
    const bound = fake.callsOf('bindFramebuffer');

    painter.diagnose().captureLayers();

    expect(fake.calls.get('bindFramebuffer')?.[bound][1]).toBe(frameTargets[0]);
  });

  it('builds a restored context at the scale set while it was lost', () => {
    const { fake, canvas, painter } = painted();
    canvas.dispatchEvent(new Event('webglcontextlost'));
    painter.setRenderScale(0.5);
    fake.calls.clear();

    canvas.dispatchEvent(new Event('webglcontextrestored'));

    const sizes = fake.calls.get('texStorage2D')?.map((call) => call.slice(3));
    // Both frame targets, and none as big as the canvas.
    expect(sizes).toContainEqual([WIDTH, HEIGHT]);
    expect(sizes).not.toContainEqual([2 * WIDTH, 2 * HEIGHT]);
  });

  it('unbinds the last frame once the floor is laid on it', () => {
    const { fake, painter } = painted();

    painter.paint(frame());
    painter.paint(frame());

    const { draws, frameStarts } = replay(fake);
    const afterFloor = draws[frameStarts[1] + 1];
    expect(afterFloor).toBeDefined();
    // The floor read it on unit 2; nothing after it in the frame may.
    expect(draws[frameStarts[1]].units.get(2)).not.toBeNull();
    expect(afterFloor.units.get(2)).toBeNull();
  });

  it("points the zones' sampler at the floor's unit on a level without zones", () => {
    const { fake, painter } = painted();

    painter.paint(frame());

    const zones = (fake.calls.get('uniform1i') ?? []).filter(
      ([location]) => (location as { name: string }).name === 'uZones'
    );
    expect(zones).toEqual([[{ name: 'uZones' }, 0]]);
  });

  it('shows the frame it built last, at once and when asked again', () => {
    const { fake, painter } = painted();
    painter.paint(frame());
    painter.paint(frame());

    painter.showLastFrame();

    const { draws, frameTargets, textureOf } = replay(fake);
    const shown = draws.filter(({ framebuffer }) => framebuffer == null);
    // Which frame's texture each copy took: the fakes only differ by identity.
    const built = frameTargets.map((target) => textureOf.get(target));
    expect(shown.map(({ units }) => built.indexOf(units.get(0)))).toEqual([
      0, 1, 1,
    ]);
  });

  it('lays the floor, the zones and the walls again in a restored context', () => {
    const { fake, canvas, painter } = painterOnFakeContext(WIDTH, HEIGHT);
    const walls = [{ x: 1, y: 1, width: 2, height: 2 }];
    // The walls' layer shows all of the arena, its first row at the top.
    const wallLayings = () =>
      uniformCalls(fake, 'uniform4f', 'uView').filter(
        ([, , , height]) => height === -HEIGHT
      ).length;
    painter.setFloor(arenaTheme('petri-dish'), [
      { kind: 'ice', x: 8, y: 4, width: 8, height: 8 },
    ]);
    painter.paint({ ...frame(), walls });
    expect(fake.callsOf('texSubImage2D')).toBe(2);
    expect(wallLayings()).toBe(1);

    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    painter.paint({ ...frame(), walls });

    expect(fake.callsOf('texSubImage2D')).toBe(4);
    expect(wallLayings()).toBe(2);
    expect(uniformCalls(fake, 'uniform1i', 'uHasZones')).toEqual([[1], [1]]);
  });

  it('never samples the target a frame is drawn into, after a new scale and a restored context too', () => {
    const { fake, canvas, painter } = painted();

    painter.paint(frame());
    painter.showLastFrame();
    painter.setRenderScale(0.5);
    painter.paint(frame());
    painter.paint(frame());
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    painter.paint(frame());
    painter.paint(frame());

    const played = replay(fake);
    expect(played.frameTargets).toHaveLength(5);
    expect(sampledWhileDrawnInto(played)).toEqual([]);
  });
});

describe('GlArenaPainter fronts', () => {
  const WIDTH = 40;
  const HEIGHT = 24;

  /** A colony of the GPU simulation, in a colour of its own. */
  function colony(color: number[], owner: number): PaintedColony {
    return {
      kind: 'state',
      look: 'slime',
      color,
      boostTarget: null,
      state: {},
      effects: {},
      owner,
      bounds: { minX: 0, minY: 0, maxX: WIDTH - 1, maxY: HEIGHT - 1 },
    } as unknown as PaintedColony;
  }

  const COLONIES = [
    colony([255, 140, 0, 255], 1),
    colony([40, 120, 255, 255], 2),
  ];

  /** Orange (the first colony) holds the left, blue the right. */
  const war = aWar();

  function frame(blockCounts: BlockCounts | null, timeSec: number): ArenaFrame {
    return {
      clear: false,
      deltaTimeSec: 1 / 30,
      timeSec,
      view: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
      walls: [],
      dynamicWalls: [],
      colonies: COLONIES,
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

  /** The instanced draws of the last frame painted. */
  function instancedDraws(
    blockCounts: (tick: number) => BlockCounts | null
  ): number {
    const { fake, painter } = painterOnFakeContext(WIDTH, HEIGHT);
    painter.setFloor(arenaTheme('petri-dish'), []);
    let before = 0;
    for (let tick = 0; tick < 60; tick++) {
      before = fake.callsOf('drawArraysInstanced');
      // A frame a thirtieth of a second on: two ticks of the war.
      const counts = blockCounts(tick);
      painter.paint(frame(counts && { ...counts, tick: tick * 2 }, tick / 30));
    }
    return fake.callsOf('drawArraysInstanced') - before;
  }

  it('draws the winning side at a moving front in one more instanced call', () => {
    const still = instancedDraws(() => sideBySide(15, 15));
    const moving = instancedDraws((tick) => {
      const orange = tick < 30 ? 15 : Math.min(28, 15 + (tick - 30));
      return sideBySide(orange, 30 - orange);
    });

    expect(moving).toBe(still + 1);
  });

  it('draws no fronts before the simulation reported its counts', () => {
    expect(instancedDraws(() => null)).toBe(
      instancedDraws(() => sideBySide(15, 15))
    );
  });
});
