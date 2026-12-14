import {
  BALANCE_VERSION,
  isLadderLevel,
  isLevelId,
  isMatchLevel,
  isRuleset,
  Ruleset,
  TICKS_PER_SEC,
  validColorPair,
} from '@wolsok/feat-shared-bacteria-engine';
import {
  isInteger,
  isObject,
} from '@wolsok/feat-shared-bacteria-engine/guards';
import { parseJson } from '@wolsok/utils-json';

/**
 * The version of what two devices say to each other - a new one for every
 * change an older game could not follow. Both sides also need the same
 * balance table, or the same inputs play another match.
 */
export const NET_VERSION = `3/${BALANCE_VERSION}`;

/**
 * What a device understands beyond {@link NET_VERSION}, named in its hello.
 * A released client drops a message kind it does not know and the hello
 * fields it does not read, so a new message joins the protocol as a
 * feature - sent only to a peer that named it - instead of a new version
 * that would part the releases.
 */
export const NET_FEATURES = ['room', 'arena'] as const;

/** One feature of {@link NET_FEATURES}. */
export type NetFeature = (typeof NET_FEATURES)[number];

/**
 * What the guest says in the room between matches (feature `room`): the
 * level it would like next, and the level it said ready for - each a level
 * that plays online, or null. Ready holds only while that level is set, so
 * the host never shows it for a level the guest did not agree to.
 */
export interface GuestRoomState {
  wish: string | null;
  readyFor: string | null;
}

/**
 * The arena the host picked for both seats (feature `arena`): the level it
 * was picked for, and the level whose arena that level is drawn in - null
 * for its own. It holds only while that level is set, so a pick never
 * outlives its level.
 */
export interface RoomArena {
  levelId: string;
  arena: string | null;
}

/** What one seat puts in before one tick, on the engine's input grid. */
export interface TickInput {
  /** Where the stick and the keys push - (0, 0) at rest. */
  steer: [x: number, y: number];
  /** Where a finger sent the crosshair since the last tick, if anywhere. */
  drag: [x: number, y: number] | null;
  /** True when the boost was fired since the last tick. */
  boost: boolean;
}

/** The level and colours the host has set up for the next match. */
export interface OnlineSetup {
  levelId: string;
  /** The colour ids of the left (host's) and the right (guest's) colony. */
  colors: [string, string];
}

/** What starts an online match on both devices. */
export interface OnlineStart extends OnlineSetup {
  seed: number;
  /** The ruleset both devices offered - see `agreedRuleset`. */
  ruleset: Ruleset;
}

/**
 * The ruleset of a match between two devices (ADR 0015, decision 6):
 * `gpu-int` when both offer it, `cpu` else - every device can run that, so
 * a match never fails over the ruleset.
 */
export function agreedRuleset(
  own: readonly Ruleset[],
  theirs: readonly Ruleset[]
): Ruleset {
  return own.includes('gpu-int') && theirs.includes('gpu-int')
    ? 'gpu-int'
    : 'cpu';
}

/**
 * Everything that goes over the wire, told apart by `k`. The matches of a
 * connection are numbered (`n`), so what is left of one that was replaced
 * never reaches the next.
 */
export type NetMessage =
  /**
   * The first word each side says: which version of the game it runs, who
   * plays it - their uid, for their profile - the rulesets it offers and
   * the features it understands.
   */
  | {
      k: 'hello';
      v: string;
      id: string | null;
      r: Ruleset[];
      f: NetFeature[];
    }
  /** The host changed the setup of the next match. */
  | ({ k: 'setup' } & OnlineSetup)
  /** The guest's wish and ready in the room - feature `room`. */
  | ({ k: 'room' } & GuestRoomState)
  /** The arena the host picked for both - feature `arena`. */
  | ({ k: 'arena' } & RoomArena)
  /**
   * The guest's own colours - its pick first - for the host to make the
   * match's pair from (see `onlineColors`).
   */
  | { k: 'colors'; colors: [string, string] }
  /** The host starts a match, on the ruleset both offered. */
  | ({ k: 'start'; n: number } & OnlineStart)
  /** A seat's input for tick `t`. */
  | ({ k: 'in'; n: number; t: number } & TickInput)
  /** The checksum of the match after tick `t` - see `matchChecksum`. */
  | { k: 'sum'; n: number; t: number; h: number }
  /** The other side leaves. */
  | { k: 'bye' };

/** The longest match a tick may belong to: an hour. */
const MAX_TICK = 60 * 60 * TICKS_PER_SEC;
/** The biggest seed or match number. */
const MAX_UINT32 = 2 ** 32 - 1;

/**
 * Reads what the other device sent - null for anything that is not a
 * message of this version. The other device is not trusted: every field is
 * checked, and what reaches the match is on the input grid.
 */
export function parseNetMessage(data: unknown): NetMessage | null {
  const value = typeof data === 'string' ? parseJson(data) : null;
  if (!isObject(value)) {
    return null;
  }
  switch (value['k']) {
    case 'hello': {
      const { v, id, r } = value;
      if (typeof v !== 'string') {
        return null;
      }
      // Whatever else it offers, every device runs the CPU's ruleset.
      const offers: Ruleset[] = Array.isArray(r)
        ? r.filter(isRuleset).filter((ruleset) => ruleset !== 'cpu')
        : [];
      return {
        k: 'hello',
        v,
        id: isPlayerId(id) ? id : null,
        r: ['cpu', ...new Set(offers)],
        f: parseFeatures(value['f']),
      };
    }
    case 'room':
      // A level this build does not play online - a newer build's - reads
      // as none, and the rest of the message still counts.
      return {
        k: 'room',
        wish: matchLevelOrNull(value['wish']),
        readyFor: matchLevelOrNull(value['readyFor']),
      };
    case 'arena': {
      // The arena only changes the look: an unknown one - a newer build's -
      // reads as the level's own, but a word for no level is no word.
      const { levelId, arena } = value;
      return isMatchLevel(levelId)
        ? {
            k: 'arena',
            levelId,
            arena:
              typeof arena === 'string' && isLadderLevel(arena) ? arena : null,
          }
        : null;
    }
    case 'setup': {
      const setup = parseSetup(value);
      return setup === null ? null : { k: 'setup', ...setup };
    }
    case 'colors': {
      const colors = validColorPair(value['colors']);
      return colors === null ? null : { k: 'colors', colors };
    }
    case 'start': {
      const setup = parseSetup(value);
      const { seed, n, ruleset } = value;
      return setup === null ||
        !isUpTo(seed, MAX_UINT32) ||
        !isUpTo(n, MAX_UINT32) ||
        !isRuleset(ruleset)
        ? null
        : { k: 'start', n, ...setup, seed, ruleset };
    }
    case 'in': {
      const { t, n } = value;
      const steer = parsePair(value['steer'], 1);
      const drag =
        value['drag'] === null ? null : parsePair(value['drag'], 1e5);
      const boost = value['boost'];
      if (
        !isUpTo(t, MAX_TICK) ||
        !isUpTo(n, MAX_UINT32) ||
        steer === null ||
        (drag === null && value['drag'] !== null) ||
        typeof boost !== 'boolean'
      ) {
        return null;
      }
      return { k: 'in', n, t, steer, drag, boost };
    }
    case 'sum': {
      const { t, h, n } = value;
      return isUpTo(t, MAX_TICK) &&
        isUpTo(h, MAX_UINT32) &&
        isUpTo(n, MAX_UINT32)
        ? { k: 'sum', n, t, h }
        : null;
    }
    case 'bye':
      return { k: 'bye' };
    default:
      return null;
  }
}

function parseSetup(value: Record<string, unknown>): OnlineSetup | null {
  const levelId = value['levelId'];
  const colors = validColorPair(value['colors']);
  return isLevelId(levelId) && colors != null ? { levelId, colors } : null;
}

/**
 * The known features a hello names - none for an older release's hello,
 * which names none, or for anything that is no list.
 */
function parseFeatures(value: unknown): NetFeature[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return NET_FEATURES.filter((feature) => value.includes(feature));
}

function matchLevelOrNull(value: unknown): string | null {
  return isMatchLevel(value) ? value : null;
}

/** Two finite numbers no further from 0 than `limit`. */
function parsePair(value: unknown, limit: number): [number, number] | null {
  if (!Array.isArray(value) || value.length !== 2) {
    return null;
  }
  const [x, y] = value;
  return isWithin(x, limit) && isWithin(y, limit) ? [x, y] : null;
}

function isWithin(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Math.abs(value) <= limit;
}

/** True for something that can be a Firebase uid. */
function isPlayerId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

/** An integer from 0 to `max`. */
function isUpTo(value: unknown, max: number): value is number {
  return isInteger(value, 0, max);
}
