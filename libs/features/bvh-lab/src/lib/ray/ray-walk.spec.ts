import { describeEnd, describeStep } from './describe-step';
import { edgesOf } from './ray-overlay';
import { EVENT, EVENT_WORDS, readWalk } from './ray-walk';

/** One event; the floats are the box, or a triangle's distance. */
function event(kind: number, id: number, ...floats: number[]): number[] {
  const words = new Uint32Array(EVENT_WORDS);
  words.set([kind, id]);
  new Float32Array(words.buffer).set(floats, 2);
  return [...words];
}

const walk = readWalk({
  events: new Uint32Array([
    ...event(EVENT.nodeRead, 0),
    ...event(EVENT.boxHit, 1, 0, 0, 0, 1, 1, 1),
    ...event(EVENT.boxHit, 2, 2, 0, 0, 3, 1, 1),
    ...event(EVENT.nodeRead, 1),
    ...event(EVENT.boxHit, 9, 0, 0, 0, 0.5, 0.5, 0.5),
    ...event(EVENT.boxMissed, 8, 0.5, 0, 0, 1, 1, 1),
    ...event(EVENT.leafOpened, 9),
    ...event(EVENT.triangleTested, 77, 1e30),
    ...event(EVENT.triangleTested, 78, 4.5),
    ...event(EVENT.nodeRead, 2),
    ...event(EVENT.boxMissed, 5, 2, 0, 0, 3, 1, 1),
  ]),
  corners: new Float32Array(Array.from({ length: 18 }, (_, index) => index)),
});

describe('readWalk', () => {
  it('makes one step of each node that is read', () => {
    expect(walk).toHaveLength(3);
    expect(walk[0].node).toEqual({ low: [0, 0, 0], high: [3, 1, 1] });
    expect(walk[1].node).toBe(walk[0].hit[0]);
    expect(walk[2].node).toBe(walk[0].hit[1]);
  });

  it('knows what waits, and takes an opened leaf off the list', () => {
    expect(walk.map(({ waiting }) => waiting.length)).toEqual([0, 1, 0]);
  });

  it('keeps the nearest hit for the steps after it', () => {
    expect(walk.map(({ nearest }) => nearest)).toEqual([null, 4.5, 4.5]);
  });

  it('gives each tested triangle its own corners', () => {
    const [first, second] = walk[1].triangles;
    expect(first).toEqual({
      distance: null,
      corners: [
        [0, 1, 2],
        [3, 4, 5],
        [6, 7, 8],
      ],
    });
    expect(second.corners[0]).toEqual([9, 10, 11]);
  });
});

describe('the text of a step', () => {
  it('says what was read, hit, tested and what waits', () => {
    expect(describeStep(walk, 1)).toBe(
      'Reads a node with 2 boxes, hits 1, tests 2 triangles. ' +
        '1 waiting. Nearest hit 4.50 away.'
    );
    expect(describeStep(walk, 0)).toContain('No hit so far');
  });

  it('sums up the end', () => {
    expect(describeEnd(walk)).toBe(
      'Done after 3 steps and 2 triangle tests: hit 4.50 away.'
    );
    expect(describeEnd(walk.slice(0, 1))).toContain('1 step and');
    expect(describeEnd(walk.slice(0, 1))).toContain('hit nothing');
  });
});

describe('edgesOf', () => {
  it('gives the 12 edges of a box, each once', () => {
    const edges = edgesOf({ low: [0, 0, 0], high: [1, 2, 3] });
    expect(new Set(edges.map((edge) => JSON.stringify(edge))).size).toBe(12);
  });
});
