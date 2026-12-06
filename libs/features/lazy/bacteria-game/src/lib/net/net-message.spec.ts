import {
  LEVELS,
  MATCH_LEVELS,
  playableOnline,
} from '@wolsok/feat-shared-bacteria-engine';
import { agreedRuleset, NET_VERSION, parseNetMessage } from './net-message';

const send = (value: unknown) => JSON.stringify(value);

describe('parseNetMessage', () => {
  it('reads every kind of message', () => {
    expect(parseNetMessage(send({ k: 'hello', v: NET_VERSION }))).toEqual({
      k: 'hello',
      v: NET_VERSION,
      id: null,
      r: ['cpu'],
      f: [],
    });
    expect(
      parseNetMessage(
        send({ k: 'hello', v: NET_VERSION, id: 'uid_1-A', r: ['gpu-int'] })
      )
    ).toEqual({
      k: 'hello',
      v: NET_VERSION,
      id: 'uid_1-A',
      r: ['cpu', 'gpu-int'],
      f: [],
    });
    expect(
      parseNetMessage(
        send({ k: 'hello', v: NET_VERSION, id: '../x', r: ['gpu', 7, 'cpu'] })
      )
    ).toEqual({ k: 'hello', v: NET_VERSION, id: null, r: ['cpu'], f: [] });
    expect(
      parseNetMessage(
        send({ k: 'room', wish: 'corridors', readyFor: 'petri-dish' })
      )
    ).toEqual({ k: 'room', wish: 'corridors', readyFor: 'petri-dish' });
    expect(
      parseNetMessage(send({ k: 'room', wish: null, readyFor: null }))
    ).toEqual({ k: 'room', wish: null, readyFor: null });
    expect(
      parseNetMessage(
        send({ k: 'setup', levelId: 'petri-dish', colors: ['orange', 'blue'] })
      )
    ).toEqual({
      k: 'setup',
      levelId: 'petri-dish',
      colors: ['orange', 'blue'],
    });
    expect(
      parseNetMessage(
        send({
          k: 'start',
          n: 2,
          seed: 77,
          levelId: 'petri-dish',
          colors: ['orange', 'blue'],
          ruleset: 'gpu-int',
        })
      )
    ).toEqual({
      k: 'start',
      n: 2,
      seed: 77,
      levelId: 'petri-dish',
      colors: ['orange', 'blue'],
      ruleset: 'gpu-int',
    });
    expect(
      parseNetMessage(
        send({
          k: 'in',
          n: 1,
          t: 9,
          steer: [0.5, -1],
          drag: [3, 4],
          boost: true,
        })
      )
    ).toEqual({
      k: 'in',
      n: 1,
      t: 9,
      steer: [0.5, -1],
      drag: [3, 4],
      boost: true,
    });
    expect(parseNetMessage(send({ k: 'sum', n: 1, t: 60, h: 99 }))).toEqual({
      k: 'sum',
      n: 1,
      t: 60,
      h: 99,
    });
    expect(parseNetMessage(send({ k: 'bye' }))).toEqual({ k: 'bye' });
  });

  it('reads the features a hello names, keeping only known ones', () => {
    expect(
      parseNetMessage(
        send({ k: 'hello', v: NET_VERSION, id: null, r: [], f: ['room'] })
      )
    ).toMatchObject({ k: 'hello', f: ['room'] });
    expect(
      parseNetMessage(
        send({
          k: 'hello',
          v: NET_VERSION,
          id: null,
          r: [],
          f: ['chat', 7, 'room', 'room'],
        })
      )
    ).toMatchObject({ k: 'hello', f: ['room'] });
    // An older release's hello names no features: still a hello.
    expect(
      parseNetMessage(send({ k: 'hello', v: NET_VERSION, id: null, r: [] }))
    ).toMatchObject({ k: 'hello', f: [] });
    expect(
      parseNetMessage(send({ k: 'hello', v: NET_VERSION, f: 'room' }))
    ).toMatchObject({ k: 'hello', f: [] });
  });

  it('keeps the version, so released clients still play this one', () => {
    expect(NET_VERSION).toMatch(/^3\//);
  });

  it('reads a level that plays no online match as none, keeping the rest', () => {
    const bigMap = LEVELS.find((level) => !playableOnline(level));
    expect(bigMap).toBeDefined();
    expect(MATCH_LEVELS.map(({ id }) => id)).toContain('petri-dish');
    expect(
      parseNetMessage(
        send({ k: 'room', wish: bigMap?.id, readyFor: 'petri-dish' })
      )
    ).toEqual({ k: 'room', wish: null, readyFor: 'petri-dish' });
    // A newer build's level: its wish is unknown here, its ready still holds.
    expect(
      parseNetMessage(
        send({ k: 'room', wish: 'not-yet-built', readyFor: 'petri-dish' })
      )
    ).toEqual({ k: 'room', wish: null, readyFor: 'petri-dish' });
    expect(
      parseNetMessage(send({ k: 'room', wish: 3, readyFor: true }))
    ).toEqual({ k: 'room', wish: null, readyFor: null });
  });

  it("reads the host's arena for a level, an unknown arena as its own", () => {
    expect(
      parseNetMessage(
        send({ k: 'arena', levelId: 'petri-dish', arena: 'hourglass' })
      )
    ).toEqual({ k: 'arena', levelId: 'petri-dish', arena: 'hourglass' });
    expect(
      parseNetMessage(send({ k: 'arena', levelId: 'petri-dish', arena: null }))
    ).toEqual({ k: 'arena', levelId: 'petri-dish', arena: null });
    // A newer build's arena, or anything else: the level's own.
    expect(
      parseNetMessage(
        send({ k: 'arena', levelId: 'petri-dish', arena: 'not-yet-built' })
      )
    ).toEqual({ k: 'arena', levelId: 'petri-dish', arena: null });
    expect(
      parseNetMessage(send({ k: 'arena', levelId: 'petri-dish', arena: 7 }))
    ).toEqual({ k: 'arena', levelId: 'petri-dish', arena: null });
    // Without a level that plays online, the word belongs to no level.
    const bigMap = LEVELS.find((level) => !playableOnline(level));
    expect(
      parseNetMessage(
        send({ k: 'arena', levelId: bigMap?.id, arena: 'hourglass' })
      )
    ).toBeNull();
    expect(
      parseNetMessage(send({ k: 'arena', arena: 'hourglass' }))
    ).toBeNull();
  });

  it('drops what is no message of this game', () => {
    expect(parseNetMessage('{')).toBeNull();
    expect(parseNetMessage(42)).toBeNull();
    expect(parseNetMessage(send({ k: 'teleport' }))).toBeNull();
    expect(
      parseNetMessage(
        send({ k: 'setup', levelId: 'nowhere', colors: ['orange', 'blue'] })
      )
    ).toBeNull();
    expect(
      parseNetMessage(
        send({ k: 'setup', levelId: 'petri-dish', colors: ['blue', 'blue'] })
      )
    ).toBeNull();
    // A push harder than a stick's, a tick before the match.
    expect(
      parseNetMessage(
        send({ k: 'in', n: 1, t: 9, steer: [5, 0], drag: null, boost: false })
      )
    ).toBeNull();
    expect(
      parseNetMessage(
        send({ k: 'in', n: 1, t: -1, steer: [0, 0], drag: null, boost: false })
      )
    ).toBeNull();
    expect(
      parseNetMessage(
        send({
          k: 'start',
          n: 1,
          seed: -3,
          levelId: 'petri-dish',
          colors: ['orange', 'blue'],
          ruleset: 'cpu',
        })
      )
    ).toBeNull();
    expect(
      parseNetMessage(
        send({
          k: 'start',
          n: 1,
          seed: 3,
          levelId: 'petri-dish',
          colors: ['orange', 'blue'],
          ruleset: 'gpu',
        })
      )
    ).toBeNull();
  });
});

describe('agreedRuleset', () => {
  it('takes gpu-int only when both devices offer it', () => {
    expect(agreedRuleset(['cpu', 'gpu-int'], ['cpu', 'gpu-int'])).toBe(
      'gpu-int'
    );
    expect(agreedRuleset(['cpu', 'gpu-int'], ['cpu'])).toBe('cpu');
    expect(agreedRuleset(['cpu'], ['cpu', 'gpu-int'])).toBe('cpu');
    expect(agreedRuleset(['cpu'], ['cpu'])).toBe('cpu');
  });
});
