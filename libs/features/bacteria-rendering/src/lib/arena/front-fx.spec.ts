import type { BlockCounts, Rect } from '@wolsok/feat-shared-bacteria-engine';
import { FrontFrame, FrontFx, spaceOut } from './front-fx';
import { REDUCED_MOTION_SHARE, WeaponMark } from './weapon-fx';

const TICK_SEC = 1 / 30;
const CELL_SIZE = 8;
const WIDTH = 5;
const HEIGHT = 3;
const ORANGE = [255, 140, 0, 255];
const BLUE = [40, 120, 255, 255];
const WHOLE_ARENA: Rect = {
  x: 0,
  y: 0,
  width: WIDTH * CELL_SIZE,
  height: HEIGHT * CELL_SIZE,
};

/**
 * Orange holds the two left columns, blue the two right ones, and they
 * share the middle column - `orange` and `blue` bacteria in each block.
 */
function sideBySide(orange: number, blue: number): BlockCounts {
  const counts = [
    new Uint32Array(WIDTH * HEIGHT),
    new Uint32Array(WIDTH * HEIGHT),
  ];
  for (let by = 0; by < HEIGHT; by++) {
    for (let bx = 0; bx < WIDTH; bx++) {
      const block = by * WIDTH + bx;
      if (bx < 2) {
        counts[0][block] = 20;
      } else if (bx > 2) {
        counts[1][block] = 20;
      } else {
        counts[0][block] = orange;
        counts[1][block] = blue;
      }
    }
  }
  return { blocksX: WIDTH, blocksY: HEIGHT, cellSize: CELL_SIZE, counts };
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

function frame(
  blockCounts: BlockCounts | null,
  timeSec: number,
  overrides: Partial<FrontFrame> = {}
): FrontFrame {
  return {
    deltaTimeSec: TICK_SEC,
    timeSec,
    reducedMotion: false,
    view: WHOLE_ARENA,
    blockSource: war.showing(blockCounts),
    colonies: [{ color: ORANGE }, { color: BLUE }],
    particleBudget: 170,
    // The chevrons' specs draw the look with two ellipse arms; the
    // surge's set their look themselves.
    frontLook: 'glow',
    ...overrides,
  };
}

/** A second of a still front, then orange pushing blue back for a second. */
function orangeAdvances(
  fx: FrontFx,
  overrides: Partial<FrontFrame> = {}
): number {
  let timeSec = 0;
  const ticks = Math.round(1 / TICK_SEC);
  for (let tick = 0; tick < ticks; tick++) {
    fx.update(frame(sideBySide(15, 15), (timeSec += TICK_SEC), overrides));
  }
  for (let tick = 1; tick <= ticks; tick++) {
    const orange = Math.round(15 + (13 * tick) / ticks);
    fx.update(
      frame(sideBySide(orange, 30 - orange), (timeSec += TICK_SEC), overrides)
    );
  }
  return timeSec;
}

function marks(fx: FrontFx): WeaponMark[] {
  return Array.from({ length: fx.marks.count }, (_, i) => ({
    ...fx.marks.at(i),
  }));
}

/** The arms of the chevrons in the colony's colour, without their rims. */
function arms(fx: FrontFx): WeaponMark[] {
  return fx.marks
    .ofKind('ellipse')
    .filter((mark) => mark.color[0] === ORANGE[0] || mark.color[0] === BLUE[0]);
}

describe('FrontFx', () => {
  it('draws nothing without block counts', () => {
    const fx = new FrontFx();
    fx.update(frame(null, 0));
    expect(fx.marks.count).toBe(0);
  });

  it('draws nothing at a front that stands still', () => {
    const fx = new FrontFx();
    for (let tick = 0; tick < 60; tick++) {
      fx.update(frame(sideBySide(15, 15), tick * TICK_SEC));
    }
    expect(fx.marks.count).toBe(0);
  });

  it("glows in the winner's colour along the front", () => {
    const fx = new FrontFx();
    orangeAdvances(fx);

    const glows = fx.marks.ofKind('glow');
    // The three blocks of the middle column.
    expect(glows).toHaveLength(3);
    for (const glow of glows) {
      expect(glow.color).toEqual(ORANGE.slice(0, 3));
      expect(glow.x).toBe(2.5 * CELL_SIZE);
      expect(glow.alpha).toBeGreaterThan(0.2);
    }
  });

  it("points chevrons in the winner's colour the way it pushes", () => {
    const fx = new FrontFx();
    orangeAdvances(fx, { reducedMotion: true });

    const bodies = arms(fx);
    expect(bodies.length).toBeGreaterThan(0);
    expect(bodies.length % 2).toBe(0);
    for (const arm of bodies) {
      expect(arm.color).toEqual(ORANGE.slice(0, 3));
      // Lighter at the tip, so the arm reads as pointing.
      expect(arm.color2[2]).toBeGreaterThan(ORANGE[2]);
      // Each arm runs towards a tip on the right, into blue.
      expect(Math.cos(arm.angle)).toBeGreaterThan(0.5);
    }
    // The two arms of a chevron meet at its tip.
    const [left, right] = bodies;
    const tip = (arm: WeaponMark) => [
      arm.x + Math.cos(arm.angle) * arm.radius,
      arm.y + Math.sin(arm.angle) * arm.radius,
    ];
    expect(tip(left)[0]).toBeCloseTo(tip(right)[0], 5);
    expect(tip(left)[1]).toBeCloseTo(tip(right)[1], 5);
  });

  it('rims every arm dark, so it reads on either colony', () => {
    const fx = new FrontFx();
    orangeAdvances(fx);

    const ellipses = fx.marks.ofKind('ellipse');
    const rims = ellipses.filter((mark) => !arms(fx).includes(mark));
    expect(rims).toHaveLength(arms(fx).length);
    for (const rim of rims) {
      expect(Math.max(...rim.color)).toBeLessThan(40);
    }
    // Under the arms: drawn first.
    const all = marks(fx);
    const firstBody = all.findIndex(
      (mark) => mark.kind === 'ellipse' && mark.color[0] === ORANGE[0]
    );
    const lastRim = all.findLastIndex(
      (mark) => mark.kind === 'ellipse' && mark.color[0] !== ORANGE[0]
    );
    expect(lastRim).toBeLessThan(firstBody);
  });

  it('draws a clearer lead bigger and more opaque', () => {
    const clear = new FrontFx();
    orangeAdvances(clear);
    const faint = new FrontFx();
    let timeSec = 0;
    for (let tick = 0; tick < 30; tick++) {
      faint.update(frame(sideBySide(15, 15), (timeSec += TICK_SEC)));
    }
    for (let tick = 1; tick <= 30; tick++) {
      const orange = 15 + Math.round((2 * tick) / 30);
      faint.update(
        frame(sideBySide(orange, 30 - orange), (timeSec += TICK_SEC))
      );
    }

    const [clearArm] = arms(clear);
    const [faintArm] = arms(faint);
    expect(faintArm).toBeDefined();
    expect(clearArm.radius).toBeGreaterThan(faintArm.radius);
    expect(clearArm.alpha).toBeGreaterThan(faintArm.alpha);
  });

  it('sways the chevrons, but holds them still with reduced motion', () => {
    /** How far a chevron's tip sits ahead of its block's centre, in arms. */
    const lead = (fx: FrontFx): number[] => {
      const bodies = arms(fx);
      return bodies
        .filter((_, i) => i % 2 === 0)
        .map((arm) => {
          const tipX = arm.x + Math.cos(arm.angle) * arm.radius;
          const tipY = arm.y + Math.sin(arm.angle) * arm.radius;
          // Every chevron stands in the middle column.
          const centreX = 2.5 * CELL_SIZE;
          const centreY = (Math.floor(arm.y / CELL_SIZE) + 0.5) * CELL_SIZE;
          return Math.hypot(tipX - centreX, tipY - centreY) / arm.radius;
        });
    };

    const still = new FrontFx();
    orangeAdvances(still, { reducedMotion: true });
    for (const ahead of lead(still)) {
      expect(ahead).toBeCloseTo(1, 1);
    }

    const swaying = new FrontFx();
    orangeAdvances(swaying);
    expect(lead(swaying).some((ahead) => Math.abs(ahead - 1) > 0.05)).toBe(
      true
    );
  });

  it('leaves out the fronts outside the view', () => {
    const fx = new FrontFx();
    orangeAdvances(fx, {
      view: { x: 0, y: 0, width: CELL_SIZE, height: HEIGHT * CELL_SIZE },
    });
    expect(fx.marks.count).toBe(0);
  });

  it('draws no more fronts than the particle budget allows', () => {
    const fx = new FrontFx();
    orangeAdvances(fx, { particleBudget: 5 });
    expect(fx.marks.ofKind('glow')).toHaveLength(1);
  });
});

describe('FrontFx over time', () => {
  it('starts over where the war jumped', () => {
    const fx = new FrontFx();
    let timeSec = 0;
    for (let tick = 0; tick < 30; tick++) {
      fx.update(frame(sideBySide(15, 15), (timeSec += TICK_SEC)));
    }
    // A seek lands where orange holds the middle: no fight was seen.
    fx.update(
      frame(sideBySide(28, 2), (timeSec += TICK_SEC), { warJumped: true })
    );
    for (let tick = 0; tick < 15; tick++) {
      fx.update(frame(sideBySide(28, 2), (timeSec += TICK_SEC)));
    }
    expect(fx.marks.count).toBe(0);

    // Without the jump the same counts read as orange pushing.
    const unwarned = new FrontFx();
    timeSec = 0;
    for (let tick = 0; tick < 30; tick++) {
      unwarned.update(frame(sideBySide(15, 15), (timeSec += TICK_SEC)));
    }
    for (let tick = 0; tick < 16; tick++) {
      unwarned.update(frame(sideBySide(28, 2), (timeSec += TICK_SEC)));
    }
    expect(unwarned.marks.count).toBeGreaterThan(0);
  });

  it('fades a chevron out with its front, rather than drop it', () => {
    const fx = new FrontFx();
    let timeSec = orangeAdvances(fx);
    let lastAlpha = 1;
    // The front stands still: its chevrons fade until they are gone.
    for (let tick = 0; tick < 120 && arms(fx).length > 0; tick++) {
      lastAlpha = Math.max(...arms(fx).map((arm) => arm.alpha));
      fx.update(frame(sideBySide(28, 2), (timeSec += TICK_SEC)));
    }
    expect(arms(fx)).toHaveLength(0);
    // Nothing left to see by the time the front stops showing.
    expect(lastAlpha).toBeLessThan(0.02);
  });

  it('reads the block counts ten times a second, and at once after a jump', () => {
    const fx = new FrontFx();
    let reads = 0;
    const blockSource = {
      blockCounts: () => {
        reads++;
        return sideBySide(15, 15);
      },
    };
    for (let tick = 0; tick < 60; tick++) {
      fx.update(frame(null, tick / 60, { blockSource, deltaTimeSec: 1 / 60 }));
    }
    // A second of frames at 60 per second: about ten reads.
    expect(reads).toBeGreaterThanOrEqual(9);
    expect(reads).toBeLessThanOrEqual(11);

    // While the war jumps nothing is read; the frame after reads at once.
    reads = 0;
    fx.update(
      frame(null, 1.01, { blockSource, deltaTimeSec: 1 / 60, warJumped: true })
    );
    expect(reads).toBe(0);
    fx.update(frame(null, 1.02, { blockSource, deltaTimeSec: 1 / 60 }));
    expect(reads).toBe(1);
  });

  it('starts over for another war - a new match on the same painter', () => {
    const fx = new FrontFx();
    let timeSec = orangeAdvances(fx);
    expect(fx.marks.count).toBeGreaterThan(0);

    // The next match's simulation, with its colonies apart at first.
    const next = { blockCounts: () => sideBySide(15, 15) };
    for (let tick = 0; tick < 30; tick++) {
      fx.update(frame(null, (timeSec += TICK_SEC), { blockSource: next }));
    }
    expect(fx.marks.count).toBe(0);
  });

  it('keeps its fronts apart as their number shrinks and grows again', () => {
    const fx = new FrontFx();
    let timeSec = orangeAdvances(fx);
    const glowsOf = () =>
      fx.marks.ofKind('glow').map((glow) => `${glow.x},${glow.y}`);
    const before = glowsOf();
    expect(new Set(before).size).toBe(before.length);

    // The view narrows to the top row, then opens again.
    fx.update(
      frame(sideBySide(28, 2), (timeSec += TICK_SEC), {
        view: { x: 0, y: 0, width: WIDTH * CELL_SIZE, height: CELL_SIZE },
      })
    );
    // The view keeps a block's margin: the top two rows are left.
    expect(glowsOf().length).toBeLessThan(before.length);
    fx.update(frame(sideBySide(28, 2), (timeSec += TICK_SEC)));
    const after = glowsOf();
    expect(new Set(after).size).toBe(after.length);
    expect(after.sort()).toEqual([...before].sort());
  });

  it('draws as many fronts with reduced motion', () => {
    const budget = 5;
    const full = new FrontFx();
    orangeAdvances(full, { particleBudget: budget });
    const reduced = new FrontFx();
    orangeAdvances(reduced, {
      reducedMotion: true,
      particleBudget: Math.round(budget * REDUCED_MOTION_SHARE),
    });

    expect(reduced.marks.ofKind('glow')).toHaveLength(
      full.marks.ofKind('glow').length
    );
  });
});

describe('FrontFx looks', () => {
  it('draws the surging fight unless told otherwise', () => {
    const fx = new FrontFx();
    orangeAdvances(fx, { frontLook: undefined });

    expect(fx.marks.ofKind('glow').length).toBeGreaterThan(0);
    expect(fx.marks.ofKind('surge').length).toBeGreaterThan(0);
    expect(fx.marks.ofKind('ellipse')).toHaveLength(0);
    expect(fx.marks.ofKind('chevron')).toHaveLength(0);
  });

  it('draws glow and chevrons of two arms for glow', () => {
    const fx = new FrontFx();
    orangeAdvances(fx, { frontLook: 'glow' });

    expect(fx.marks.ofKind('glow').length).toBeGreaterThan(0);
    expect(fx.marks.ofKind('ellipse').length).toBeGreaterThan(0);
    expect(fx.marks.ofKind('surge')).toHaveLength(0);
  });

  it('draws the chevrons alone for chevrons only', () => {
    const fx = new FrontFx();
    orangeAdvances(fx, { frontLook: 'chevrons' });

    expect(fx.marks.ofKind('glow')).toHaveLength(0);
    expect(fx.marks.ofKind('ellipse').length).toBeGreaterThan(0);
  });

  it('draws each chevron as one shape on the glow for sharp chevrons', () => {
    const fx = new FrontFx();
    orangeAdvances(fx, { frontLook: 'sharp', reducedMotion: true });

    expect(fx.marks.ofKind('glow').length).toBeGreaterThan(0);
    expect(fx.marks.ofKind('ellipse')).toHaveLength(0);
    const shapes = fx.marks.ofKind('chevron');
    // A dark rim under each body.
    const bodies = shapes.filter((mark) => mark.color[0] === ORANGE[0]);
    const rims = shapes.filter((mark) => mark.color[0] !== ORANGE[0]);
    expect(bodies.length).toBeGreaterThan(0);
    expect(rims).toHaveLength(bodies.length);
    for (const body of bodies) {
      // Pointing right, into blue, its tip ahead of the middle column.
      expect(Math.cos(body.angle)).toBeGreaterThan(0.9);
      expect(body.x).toBeGreaterThan(2.5 * CELL_SIZE);
      expect(body.color2[2]).toBeGreaterThan(ORANGE[2]);
    }
    expect(rims[0].size).toBeGreaterThan(bodies[0].size);
  });
});

describe('FrontFx surge', () => {
  it("surges forward in the winner's colour, whitening where it breaks", () => {
    const fx = new FrontFx();
    orangeAdvances(fx, { frontLook: 'surge' });

    const surges = fx.marks.ofKind('surge');
    expect(surges.length).toBeGreaterThan(0);
    for (const surge of surges) {
      expect(surge.color).toEqual(ORANGE.slice(0, 3));
      expect(surge.color2[2]).toBeGreaterThan(ORANGE[2]);
      // Rolling right, into blue, from a little ahead of the middle column.
      expect(Math.cos(surge.angle)).toBeGreaterThan(0.9);
      expect(surge.x).toBeGreaterThan(2.5 * CELL_SIZE);
    }
    // On the glow: the glow is drawn first.
    const kinds = marks(fx).map((mark) => mark.kind);
    expect(kinds.lastIndexOf('glow')).toBeLessThan(kinds.indexOf('surge'));
  });

  it('surges bigger and brighter the clearer the colony wins', () => {
    const clear = new FrontFx();
    orangeAdvances(clear, { frontLook: 'surge' });
    const faint = new FrontFx();
    let timeSec = 0;
    for (let tick = 0; tick < 30; tick++) {
      faint.update(
        frame(sideBySide(15, 15), (timeSec += TICK_SEC), { frontLook: 'surge' })
      );
    }
    for (let tick = 1; tick <= 30; tick++) {
      const orange = 15 + Math.round((2 * tick) / 30);
      faint.update(
        frame(sideBySide(orange, 30 - orange), (timeSec += TICK_SEC), {
          frontLook: 'surge',
        })
      );
    }

    const [clearSurge] = clear.marks.ofKind('surge');
    const [faintSurge] = faint.marks.ofKind('surge');
    expect(faintSurge).toBeDefined();
    expect(clearSurge.radius).toBeGreaterThan(faintSurge.radius * 1.3);
    expect(clearSurge.alpha).toBeGreaterThan(faintSurge.alpha);
  });

  it('rolls on its own clock, which stands still with reduced motion', () => {
    const rolling = new FrontFx();
    const at = orangeAdvances(rolling, { frontLook: 'surge' });
    const [surge] = rolling.marks.ofKind('surge');
    expect(surge.timeSec).toBeGreaterThanOrEqual(at);
    expect(surge.timeSec).toBeLessThan(at + 1);

    const still = new FrontFx();
    orangeAdvances(still, { frontLook: 'surge', reducedMotion: true });
    expect(
      still.marks.ofKind('surge').every((mark) => mark.timeSec === 0)
    ).toBe(true);
  });

  it('surges once per spaced front, no more', () => {
    const fx = new FrontFx();
    orangeAdvances(fx, { frontLook: 'surge' });

    // Three fronts in the middle column, the outer two far enough apart.
    expect(fx.marks.ofKind('glow')).toHaveLength(3);
    expect(fx.marks.ofKind('surge')).toHaveLength(2);
  });
});

describe('spaceOut', () => {
  it('puts the strongest first and those too close to a kept one behind', () => {
    const fronts = [
      { bx: 4, by: 4 },
      { bx: 5, by: 4 },
      { bx: 4, by: 6 },
      { bx: 6, by: 5 },
    ];
    const kept = spaceOut(fronts);
    expect(kept).toBe(3);
    expect(fronts.slice(0, kept)).toEqual([
      { bx: 4, by: 4 },
      { bx: 4, by: 6 },
      { bx: 6, by: 5 },
    ]);
    expect(fronts[3]).toEqual({ bx: 5, by: 4 });
  });

  it('spaces only the first fronts it is told', () => {
    const fronts = [
      { bx: 0, by: 0 },
      { bx: 9, by: 9 },
    ];
    expect(spaceOut(fronts, 1)).toBe(1);
  });
});
