import {
  AFTERGLOW,
  behindFront,
  DEFAULT_FRONT_ROUNDNESS,
  MAX_DOTS,
  MIN_DOT_SIZE,
  MIN_DOT_SPACING,
  MIN_DOTS_ACROSS,
  dotCenters,
  dotDisplacement,
  frontRadius,
  waveGeometry,
  waveIntensity,
} from './wave-model';

const sweepMs = 1600;
const dotSize = 1.5;
const geometry = waveGeometry(1000, 400, { dotSpacing: 20, dotSize, sweepMs });
/** a time in the second sweep, when the first one left its afterglow */
const secondSweep = (ms: number): number => sweepMs + ms;

/** the x where the front crosses the row at `y` at the time `elapsedMs` */
function frontX(y: number, elapsedMs: number): number {
  const radius = frontRadius(geometry, elapsedMs);
  const dy = y - geometry.centerY;
  return geometry.centerX + Math.sqrt(radius * radius - dy * dy);
}

describe('wave model', () => {
  describe('waveGeometry', () => {
    it('centres the circle left of the element, at mid-height', () => {
      expect(geometry.centerX).toBeLessThan(0);
      expect(geometry.centerY).toBe(200);
    });

    it('starts the front at the left edge', () => {
      expect(frontX(200, 0)).toBeCloseTo(0, 6);
    });

    it('ends the sweep once the tail left the element at every row', () => {
      const end = sweepMs - 1;
      for (const y of [0, 200, 400]) {
        expect(frontX(y, end)).toBeGreaterThan(1000 + geometry.tail * 0.95);
      }
    });
  });

  describe('frontRoundness', () => {
    /** how much later the front reaches the top row than mid-height, in ms */
    function edgeLagMs(frontRoundness: number, width = 1000): number {
      const round = waveGeometry(width, 400, {
        dotSpacing: 20,
        dotSize,
        sweepMs,
        frontRoundness,
      });
      const reach = (y: number): number =>
        Math.hypot(0 - round.centerX, y - round.centerY) - round.startRadius;
      return (reach(0) / round.travel) * sweepMs;
    }

    /** the lag of the front's ends at phase 0, in CSS pixels */
    function edgeLagPx(frontRoundness: number, width = 1000): number {
      const round = waveGeometry(width, 400, {
        dotSpacing: 20,
        dotSize,
        sweepMs,
        frontRoundness,
      });
      const dy = 0 - round.centerY;
      return 0 - (round.centerX + Math.sqrt(round.startRadius ** 2 - dy * dy));
    }

    it('lights the top and the middle of a column at nearly the same time at 0', () => {
      expect(edgeLagMs(0)).toBeLessThan(1);
      expect(edgeLagPx(0)).toBeLessThan(0.5);
    });

    it('lags the ends by half the height at 1 (a half circle)', () => {
      expect(edgeLagPx(1)).toBeCloseTo(200, 6);
    });

    it('lags the ends by its share of half the height in between', () => {
      expect(edgeLagPx(0.5)).toBeCloseTo(100, 6);
      expect(edgeLagPx(0.25)).toBeCloseTo(50, 6);
    });

    it('caps the lag by the width on a narrow host', () => {
      expect(edgeLagPx(1, 150)).toBeCloseTo(150, 6);
    });

    it('is 0.5 when unset', () => {
      const unset = waveGeometry(1000, 400, {
        dotSpacing: 20,
        dotSize,
        sweepMs,
      });
      expect(unset).toEqual(
        waveGeometry(1000, 400, {
          dotSpacing: 20,
          dotSize,
          sweepMs,
          frontRoundness: DEFAULT_FRONT_ROUNDNESS,
        })
      );
      expect(DEFAULT_FRONT_ROUNDNESS).toBe(0.5);
    });

    for (const frontRoundness of [0, 0.3, 1]) {
      it(`starts at the left edge and passes every row at ${frontRoundness}`, () => {
        const round = waveGeometry(1000, 400, {
          dotSpacing: 20,
          dotSize,
          sweepMs,
          frontRoundness,
        });
        const x = (y: number, elapsedMs: number): number => {
          const radius = frontRadius(round, elapsedMs);
          const dy = y - round.centerY;
          return round.centerX + Math.sqrt(radius * radius - dy * dy);
        };
        expect(x(200, 0)).toBeCloseTo(0, 6);
        for (const y of [0, 200, 400]) {
          expect(x(y, sweepMs - 1)).toBeGreaterThan(1000 + round.tail * 0.9);
        }
      });
    }
  });

  describe('waveIntensity', () => {
    const y = 200;
    const t = sweepMs / 2;
    const front = frontX(y, t);

    it('lights nothing ahead of the front on the first sweep', () => {
      for (const x of [front + 20, front + 300, 990]) {
        expect(waveIntensity(x, y, t, geometry)).toBe(0);
      }
    });

    it('shows ahead of the front only the fading afterglow of the last sweep', () => {
      const later = secondSweep(t);
      const justAhead = waveIntensity(front + 20, y, later, geometry);
      const farAhead = waveIntensity(front + 300, y, later, geometry);
      expect(justAhead).toBeLessThan(0.01);
      expect(farAhead).toBeGreaterThan(justAhead);
      expect(farAhead).toBeLessThan(AFTERGLOW);
    });

    it('is highest just behind the front', () => {
      const peak = waveIntensity(front - 0.01, y, t, geometry);
      expect(peak).toBeCloseTo(1, 2);
      expect(waveIntensity(front - 10, y, t, geometry)).toBeLessThan(peak);
    });

    it('dims to the afterglow within about 2.5 dot spacings behind the front', () => {
      expect(waveIntensity(front - 20, y, t, geometry)).toBeGreaterThan(
        AFTERGLOW + 0.03
      );
      expect(waveIntensity(front - 50, y, t, geometry)).toBeCloseTo(
        AFTERGLOW,
        2
      );
      expect(waveIntensity(front - 300, y, t, geometry)).toBe(AFTERGLOW);
    });

    it('lets the afterglow fade in the second half of the sweep', () => {
      const late = sweepMs * 0.95;
      const leftEdge = waveIntensity(10, y, late, geometry);
      expect(leftEdge).toBeLessThan(AFTERGLOW / 2);
      expect(leftEdge).toBeGreaterThan(0);
    });

    it('lights mid-height before the edges of the same column (curved front)', () => {
      const x = frontX(200, t) - 1;
      expect(waveIntensity(x, 200, t, geometry)).toBeGreaterThan(0.9);
      expect(waveIntensity(x, 0, t, geometry)).toBeLessThan(0.01);
      expect(waveIntensity(x, 400, t, geometry)).toBeLessThan(0.01);
    });

    it('repeats every sweep after the first', () => {
      for (const x of [100, 500, 900]) {
        expect(waveIntensity(x, y, secondSweep(300), geometry)).toBeCloseTo(
          waveIntensity(x, y, secondSweep(300) + sweepMs, geometry),
          9
        );
      }
    });

    it('is always between 0 and 1', () => {
      for (let x = 0; x <= 1000; x += 37) {
        for (let time = 0; time < sweepMs; time += 97) {
          const value = waveIntensity(x, y, time, geometry);
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(1);
        }
      }
    });
  });

  describe('dotDisplacement', () => {
    it('leaves dots far from the front at rest', () => {
      expect(dotDisplacement(900, 200, 0, geometry)).toEqual({ dx: 0, dy: 0 });
    });

    it('pushes lit dots away from the centre, by less than a third of a spacing', () => {
      const t = sweepMs / 2;
      const { dx, dy } = dotDisplacement(frontX(100, t) - 15, 100, t, geometry);
      expect(dx).toBeGreaterThan(0);
      // above mid-height the push points up a little
      expect(dy).toBeLessThan(0);
      expect(Math.hypot(dx, dy)).toBeLessThan(20 / 3);
    });
  });

  describe('dot count', () => {
    it('widens a tiny spacing so the grid holds at most MAX_DOTS dots', () => {
      const tiny = waveGeometry(1000, 400, {
        dotSpacing: 0.1,
        dotSize,
        sweepMs,
      });
      expect(dotCenters(tiny).length).toBeLessThanOrEqual(MAX_DOTS);
      expect(tiny.dotSpacing).toBeGreaterThan(0.1);
    });

    it('counts the rows and columns as rounded, not just the area', () => {
      const narrow = waveGeometry(100, 140, {
        dotSpacing: 0.1,
        dotSize,
        sweepMs,
      });
      expect(dotCenters(narrow).length).toBeLessThanOrEqual(MAX_DOTS);
    });

    it('lays no dots on an empty host, without looping over its rows', () => {
      const empty = waveGeometry(0, 400, {
        dotSpacing: 0.000001,
        dotSize,
        sweepMs,
      });
      expect(dotCenters(empty)).toEqual([]);
    });

    it('keeps the asked spacing below the limit', () => {
      expect(
        waveGeometry(1000, 400, { dotSpacing: 20, dotSize, sweepMs }).dotSpacing
      ).toBe(20);
    });
  });

  describe('autoscale', () => {
    /** the defaults of the options, as a small host gets them */
    const defaults = { dotSpacing: 28, dotSize: 1.5, sweepMs };

    it('shrinks the grid of a small host to MIN_DOTS_ACROSS on its shorter side', () => {
      const button = waveGeometry(120, 36, { ...defaults, autoscale: true });
      expect(MIN_DOTS_ACROSS).toBe(6);
      expect(button.dotSpacing).toBeCloseTo(36 / 6, 9);
      expect(button.dotSize).toBe(MIN_DOT_SIZE);
      expect(MIN_DOT_SIZE).toBe(1);
    });

    it('scales every length that follows the spacing with it', () => {
      const small = waveGeometry(120, 36, { ...defaults, autoscale: true });
      const asked = waveGeometry(120, 36, { ...defaults, dotSpacing: 6 });
      expect(small).toEqual({ ...asked, dotSize: MIN_DOT_SIZE });
    });

    it('leaves a host large enough for the asked grid as it is', () => {
      const large = waveGeometry(400, 300, { ...defaults, autoscale: true });
      expect(large.dotSpacing).toBe(28);
      expect(large.dotSize).toBe(1.5);
    });

    it('shrinks the dot size with the spacing above the floor', () => {
      const card = waveGeometry(400, 84, {
        ...defaults,
        dotSize: 4,
        autoscale: true,
      });
      expect(card.dotSpacing).toBeCloseTo(14, 9);
      expect(card.dotSize).toBeCloseTo(2, 9);
    });

    it('keeps an asked dot size below the floor as asked', () => {
      const fine = waveGeometry(120, 36, {
        ...defaults,
        dotSize: 0.5,
        autoscale: true,
      });
      expect(fine.dotSize).toBe(0.5);
    });

    it('takes a number as the factor, on any host', () => {
      for (const [width, height] of [
        [120, 36],
        [1000, 800],
      ]) {
        const half = waveGeometry(width, height, {
          ...defaults,
          autoscale: 0.5,
        });
        expect(half.dotSpacing).toBe(14);
        expect(half.dotSize).toBe(MIN_DOT_SIZE);
      }
      const double = waveGeometry(1000, 800, { ...defaults, autoscale: 2 });
      expect(double.dotSpacing).toBe(56);
      expect(double.dotSize).toBe(3);
    });

    it('keeps the asked grid with false or unset, on any host', () => {
      for (const autoscale of [false, undefined]) {
        const button = waveGeometry(120, 36, { ...defaults, autoscale });
        expect(button.dotSpacing).toBe(28);
        expect(button.dotSize).toBe(1.5);
      }
    });

    it('stops at MIN_DOT_SPACING on a host only a few pixels high', () => {
      const bar = waveGeometry(300, 4, { ...defaults, autoscale: true });
      expect(MIN_DOT_SPACING).toBe(3);
      expect(bar.dotSpacing).toBe(MIN_DOT_SPACING);
      expect(bar.dotSize).toBe(MIN_DOT_SIZE);
    });

    it('keeps an asked spacing finer than MIN_DOT_SPACING as asked', () => {
      const fine = waveGeometry(300, 4, {
        ...defaults,
        dotSpacing: 2,
        autoscale: true,
      });
      expect(fine.dotSpacing).toBe(2);
    });

    it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
      'scales nothing by the factor %p',
      (autoscale) => {
        const button = waveGeometry(120, 36, { ...defaults, autoscale });
        expect(button.dotSpacing).toBe(28);
        expect(button.dotSize).toBe(1.5);
      }
    );

    it('does not scale an empty host', () => {
      const empty = waveGeometry(0, 0, { ...defaults, autoscale: true });
      expect(empty.dotSpacing).toBe(28);
      expect(empty.dotSize).toBe(1.5);
    });
  });

  describe("origin 'center'", () => {
    const centred = waveGeometry(60, 40, {
      dotSpacing: 8,
      dotSize,
      sweepMs,
      origin: 'center',
    });

    it("grows the front from the host's middle", () => {
      expect(centred.centerX).toBe(30);
      expect(centred.centerY).toBe(20);
      expect(centred.startRadius).toBe(0);
      expect(frontRadius(centred, 0)).toBe(0);
    });

    it('ends the sweep once the tail left the farthest corner', () => {
      expect(centred.endRadius).toBeCloseTo(
        Math.hypot(30, 20) + centred.tail,
        9
      );
      expect(centred.travel).toBe(centred.endRadius);
    });

    it('lights the middle first, the corners last', () => {
      const early = sweepMs * 0.05;
      expect(waveIntensity(30, 20, early, centred)).toBeGreaterThan(0.5);
      expect(waveIntensity(0, 0, early, centred)).toBe(0);
      expect(waveIntensity(60, 40, early, centred)).toBe(0);
    });

    it('ignores the front roundness', () => {
      expect(
        waveGeometry(60, 40, {
          dotSpacing: 8,
          dotSize,
          sweepMs,
          origin: 'center',
          frontRoundness: 1,
        })
      ).toEqual(centred);
    });

    it('leaves a dot right at the centre unpushed', () => {
      const halfSweep = sweepMs / 2;
      expect(dotDisplacement(30, 20, halfSweep, centred)).toEqual({
        dx: 0,
        dy: 0,
      });
    });

    it("keeps the front from the left with 'left' or unset", () => {
      const left = waveGeometry(1000, 400, {
        dotSpacing: 20,
        dotSize,
        sweepMs,
        origin: 'left',
      });
      expect(left).toEqual(geometry);
    });
  });

  describe("origin 'rotate'", () => {
    const turning = waveGeometry(80, 60, {
      dotSpacing: 8,
      dotSize,
      sweepMs,
      origin: 'rotate',
    });
    const { centerX: cx, centerY: cy } = turning;
    /** the point `radius` from the centre at `turns` of a turn clockwise from 12 o'clock */
    const at = (turns: number, radius = 20) => ({
      x: cx + radius * Math.sin(2 * Math.PI * turns),
      y: cy - radius * Math.cos(2 * Math.PI * turns),
    });
    const lit = (point: { x: number; y: number }, elapsedMs: number) =>
      waveIntensity(point.x, point.y, elapsedMs, turning);

    it("turns once a sweep around the host's middle, measured on its inscribed circle", () => {
      expect(turning.turning).toBe(true);
      expect([cx, cy]).toEqual([40, 30]);
      expect(turning.arcRadius).toBe(30);
      expect(turning.startRadius).toBe(0);
      expect(turning.travel).toBeCloseTo(2 * Math.PI * 30, 9);
    });

    it("lights clockwise from 12 o'clock, the same angle at every radius", () => {
      const quarter = sweepMs / 4;
      // just behind the ray at 3 o'clock, near and far from the centre
      expect(lit(at(0.24, 10), quarter)).toBeGreaterThan(0.5);
      expect(lit(at(0.24, 25), quarter)).toBeGreaterThan(0.5);
      // not yet reached on the first turn
      expect(lit(at(0.5), quarter)).toBe(0);
      expect(lit(at(0.9), quarter)).toBe(0);
    });

    it("carries its bright tail across 12 o'clock from the second turn on", () => {
      const justAfterTwelve = sweepMs + sweepMs * 0.01;
      const tailAcrossTwelve = lit(at(0.995), justAfterTwelve);
      expect(tailAcrossTwelve).toBeGreaterThan(AFTERGLOW + 0.1);
      expect(lit(at(0.5), justAfterTwelve)).toBeLessThan(AFTERGLOW);
    });

    it('keeps a point ahead of the ray ahead from the second turn on, up to half a turn', () => {
      // the ray at 3 o'clock on the second turn
      const t = sweepMs * 1.25;
      const quarterTurn = turning.travel / 4;
      const sixOClock = at(0.5);
      expect(behindFront(sixOClock.x, sixOClock.y, t, turning)).toBeCloseTo(
        -quarterTurn,
        6
      );
      const twelve = at(0);
      expect(behindFront(twelve.x, twelve.y, t, turning)).toBeCloseTo(
        quarterTurn,
        6
      );
      // more than half a turn ahead is less than half a turn behind
      const tenOClock = at(10 / 12);
      expect(behindFront(tenOClock.x, tenOClock.y, t, turning)).toBeCloseTo(
        turning.travel * (1 / 4 + 1 / 6),
        6
      );
    });

    it('leaves the first turn unwrapped: nothing ahead is behind yet', () => {
      const t = sweepMs * 0.25;
      const tenOClock = at(10 / 12);
      expect(behindFront(tenOClock.x, tenOClock.y, t, turning)).toBeLessThan(
        -turning.travel / 2
      );
    });

    it("puts a dot right at the centre at 12 o'clock, unpushed", () => {
      expect(behindFront(cx, cy, sweepMs / 4, turning)).toBeCloseTo(
        turning.travel / 4,
        6
      );
      expect(dotDisplacement(cx, cy, sweepMs / 4, turning)).toEqual({
        dx: 0,
        dy: 0,
      });
    });

    it('moves a dot smoothly where its distance wraps at half a turn', () => {
      // a spacing as wide as the host: the push has not died out by half a turn
      const small = waveGeometry(40, 40, {
        dotSpacing: 28,
        dotSize,
        sweepMs,
        origin: 'rotate',
      });
      let previous = dotDisplacement(14, 14, sweepMs, small);
      let previousLight = waveIntensity(14, 14, sweepMs, small);
      for (let t = sweepMs + 1; t <= 3 * sweepMs; t++) {
        const push = dotDisplacement(14, 14, t, small);
        const light = waveIntensity(14, 14, t, small);
        expect(
          Math.hypot(push.dx - previous.dx, push.dy - previous.dy)
        ).toBeLessThan(0.2);
        expect(Math.abs(light - previousLight)).toBeLessThan(0.05);
        previous = push;
        previousLight = light;
      }
    });

    it('repeats every turn after the first', () => {
      for (const turns of [0.1, 0.4, 0.8]) {
        expect(lit(at(turns), sweepMs * 1.3)).toBeCloseTo(
          lit(at(turns), sweepMs * 2.3),
          9
        );
      }
    });

    it('pushes lit dots along the turn, not away from the centre', () => {
      const quarter = sweepMs / 4;
      const threeOClock = at(0.24);
      const { dx, dy } = dotDisplacement(
        threeOClock.x,
        threeOClock.y,
        quarter,
        turning
      );
      expect(dy).toBeGreaterThan(0);
      expect(Math.abs(dx)).toBeLessThan(Math.abs(dy) / 5);
    });

    it('turns nothing for the radial origins', () => {
      expect(geometry.turning).toBe(false);
      expect(geometry.arcRadius).toBe(0);
    });
  });

  describe('dotCenters', () => {
    it('lays a grid centred in the spacing cells, covering the element', () => {
      const centers = dotCenters(
        waveGeometry(60, 40, { dotSpacing: 20, dotSize, sweepMs })
      );
      expect(centers).toEqual([
        { x: 10, y: 10 },
        { x: 30, y: 10 },
        { x: 50, y: 10 },
        { x: 10, y: 30 },
        { x: 30, y: 30 },
        { x: 50, y: 30 },
      ]);
    });
  });
});
