import { WEAPON_CODE } from '../weapon-effects';
import { WALL_BIT, ZONE_CODE, ZONE_SHIFT } from '../../levels/zones';
import { drawAt, PICK_OF_8_SHIFT, SALT, stepSalt } from './draws';
import {
  mulQ14,
  mulShr,
  ONE_Q14,
  Q14,
  Q14_DRAW_SHIFT,
  TARGET_SHIFT,
} from './fixed-point';
import {
  DIVIDE_VARIANTS,
  divideVariant,
  DRAIN_SHIFT,
  INT_COLONIES,
  INT_PELLETS,
  IntFrameUniforms,
} from './int-frame-uniforms';
import { IntEffectUniforms, intEffectOver } from './int-effects';
import { unitQ14OfInts } from './int-math';
import { INT_EFFECTS, IntMatchUniforms } from './int-uniforms';

/**
 * A bit-exact TypeScript port of the integer passes in
 * `gl/int-simulation-shaders.ts` (ADR 0015, decision 3): the coarse counts,
 * the hunt, the claim and apply pair for moving, escaping a wall and
 * dividing, the crush, combat and feeding. Pure and Node-runnable; the
 * server's verification and the CI cross-check build on it.
 *
 * - uint products go through `Math.imul(...) >>> 0` and the draws of
 *   `draws.ts`, which are GLSL's wrapping uint arithmetic;
 * - signed values stay below 2^31 (see the shaders' bounds), so `*`, `+`
 *   and `>>` on them are exact in doubles and match GLSL's int.
 *
 * The weapons' circles come in as {@link IntEffectUniforms}; without them
 * no effect acts.
 */

/** The arena as the GPU holds it - row y = 0 first, like `texImage2D`. */
export interface IntGrid {
  width: number;
  height: number;
  /** RGBA16UI texels: owner (slot + 1), Q14 energy, food, record. */
  state: Uint16Array;
  /** R8UI: bit 0 the wall, the zone code above it. */
  mask: Uint8Array;
}

/** What one frame's claim and apply passes read besides the state. */
export interface IntPassUniforms extends IntFrameUniforms {
  /** Movement steps per colony this frame - `uSteps`. */
  steps: ArrayLike<number>;
  /** The frame seed - see `frameSeed`. */
  seed: number;
  /** Q14. */
  jitter: number;
  /** Q14 energy. */
  divideThreshold: number;
  /** Q14. */
  parentShare: number;
  /** Edge of a coarse cell. */
  cellSize: number;
  /** The weapons' effects this frame - none when left out. */
  effects?: IntEffectUniforms;
}

/** What a claim and apply pair does - `uKind` in the shaders. */
export const INT_KIND = { move: 0, escape: 1, divide: 2 } as const;
export type IntKind = (typeof INT_KIND)[keyof typeof INT_KIND];

/** The event record's layout - `RECORD_MASK` and the rest in the shaders. */
const RECORD_MASK = 7;
const LOSER_SHIFT = 3;
const POISONED = 1 << 6;
const ICE_STAY = INT_EFFECTS.iceStayChance;
const CRYO_STAY = INT_EFFECTS.cryoStayChance;
const PHAGE_CONVERT = INT_EFFECTS.phageConvertChance;
const CRYO_PULSE = WEAPON_CODE['cryo-pulse'];
const AGAR_BLOOM = WEAPON_CODE['agar-bloom'];
const PHAGE_STRIKE = WEAPON_CODE['phage-strike'];
const TOXIN_BOMB = WEAPON_CODE['toxin-bomb'];

const HEAT_AGGRESSION = INT_EFFECTS.heatAggression;
const HEAT_MAX_AGGRESSION = INT_EFFECTS.heatMaxAggression;

// Module-local copies of what the inner loops read: a CommonJS build (as
// Node runs the server's) reads an imported binding through a getter on
// every use, once per cell and neighbour here.
const WALL = WALL_BIT;
const ZONE_BITS = ZONE_SHIFT;
const ZONE_ICE = ZONE_CODE.ice;
const ZONE_HEAT = ZONE_CODE.heat;
const ZONE_AGAR = ZONE_CODE.agar;
const ZONE_ANTIBIOTIC = ZONE_CODE.antibiotic;
const COLONIES = INT_COLONIES;
const VARIANTS = DIVIDE_VARIANTS;
const DRAIN_BITS = DRAIN_SHIFT;
const Q = Q14;
const ONE = ONE_Q14;
const DRAW_TO_Q14 = Q14_DRAW_SHIFT;
const PICK_OF_8 = PICK_OF_8_SHIFT;
const TARGET_BITS = TARGET_SHIFT;
const SALT_ICE = SALT.iceStay;
const SALT_CRYO = SALT.cryoStay;
const SALT_ESCAPE = SALT.escapeWall;
const SALT_JITTER_X = SALT.moveJitterX;
const SALT_JITTER_Y = SALT.moveJitterY;
const SALT_OCTANT = SALT.moveOctant;
const SALT_AXIS = SALT.moveAxisFirst;
const SALT_FALLBACK = SALT.moveFallback;
const SALT_DIVIDE = SALT.divideChance;
const SALT_SPOT = SALT.divideSpot;
const SALT_PRIORITY = SALT.claimPriority;
const SALT_CONSUME = SALT.consume;
const SALT_PHAGE = SALT.phageConvert;
const draw = drawAt;
const effectOver = intEffectOver;
const mulQ = mulQ14;
const mulShift = mulShr;
const unit14 = unitQ14OfInts;

/** No effects at all - what a plain match has. */
const NO_EFFECTS: IntEffectUniforms = {
  circles: new Int32Array(0),
  kinds: new Int32Array(0),
  count: 0,
};

/** The eight neighbours, in the shaders' order: x, then y. */
const NX = Int8Array.of(-1, 0, 1, -1, 1, -1, 0, 1);
const NY = Int8Array.of(-1, -1, -1, 0, 0, 1, 1, 1);
/** The neighbours counterclockwise from +x - the octants of a direction. */
const OX = Int8Array.of(1, 1, 0, -1, -1, -1, 0, 1);
const OY = Int8Array.of(0, 1, 1, 1, 0, -1, -1, -1);

/** The eight neighbours as offsets in cells on a grid `width` wide. */
function neighbourOffsets(width: number): Int32Array {
  return Int32Array.from(NX, (dx, i) => NY[i] * width + dx);
}

/**
 * Sets `bit` in the entries of `mask` within `radius` of `centre` - the
 * columns, or the rows, something reaches.
 */
function markReach(
  mask: Int32Array,
  centre: number,
  radius: number,
  bit: number
): void {
  const last = Math.min(mask.length - 1, centre + radius);
  for (let at = Math.max(0, centre - radius); at <= last; at++) {
    mask[at] |= bit;
  }
}

/** How many bits of a 32 bit value are set. */
function bitCount(value: number): number {
  let count = 0;
  for (let rest = value; rest !== 0; rest &= rest - 1) {
    count++;
  }
  return count;
}

/** Bacteria per colony in each coarse cell, 4 per block - `INFLUENCE_FRAGMENT`. */
export function intInfluence(grid: IntGrid, cellSize: number): Uint32Array {
  const blocksX = Math.ceil(grid.width / cellSize);
  const blocksY = Math.ceil(grid.height / cellSize);
  const counts = new Uint32Array(blocksX * blocksY * 4);
  const { width, height, state } = grid;
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / cellSize) * blocksX;
    for (let x = 0; x < width; x++) {
      const owner = state[(y * width + x) * 4];
      if (owner !== 0) {
        counts[(row + Math.floor(x / cellSize)) * 4 + owner - 1]++;
      }
    }
  }
  return counts;
}

/**
 * The hunt of every colony, x and y per colony per block, Q14 - both hunt
 * textures of `INT_HUNT_FRAGMENT` in one array: `out`, a new one unless
 * given, every entry of it written.
 */
export function intHunt(
  counts: Uint32Array,
  blocksX: number,
  blocksY: number,
  out: Int32Array = new Int32Array(blocksX * blocksY * INT_COLONIES * 2)
): Int32Array {
  const unit = new Int32Array(2);
  const tx = new Int32Array(INT_COLONIES);
  const ty = new Int32Array(INT_COLONIES);
  // The bacteria of each block, inside a border of none: the blocks off
  // the arena pull nobody.
  const stride = blocksX + 2;
  const totals = new Uint32Array(stride * (blocksY + 2));
  for (let cy = 0; cy < blocksY; cy++) {
    for (let cx = 0; cx < blocksX; cx++) {
      const at = (cy * blocksX + cx) * 4;
      totals[(cy + 1) * stride + cx + 1] =
        counts[at] + counts[at + 1] + counts[at + 2] + counts[at + 3];
    }
  }
  for (let cy = 0; cy < blocksY; cy++) {
    for (let cx = 0; cx < blocksX; cx++) {
      const base = (cy * blocksX + cx) * INT_COLONIES * 2;
      const above = cy * stride + cx;
      const here = above + stride;
      const below = here + stride;
      if (
        (totals[above] |
          totals[above + 1] |
          totals[above + 2] |
          totals[here] |
          totals[here + 2] |
          totals[below] |
          totals[below + 1] |
          totals[below + 2]) ===
        0
      ) {
        // Nobody around pulls anybody - most blocks of an arena. Written
        // out, as `out` may be the buffer of the tick before.
        out.fill(0, base, base + INT_COLONIES * 2);
        continue;
      }
      tx.fill(0);
      ty.fill(0);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const total = totals[here + dy * stride + dx + 1];
          if (total === 0 || (dx === 0 && dy === 0)) {
            continue;
          }
          const at = ((cy + dy) * blocksX + cx + dx) * 4;
          for (let i = 0; i < INT_COLONIES; i++) {
            const enemies = total - counts[at + i];
            tx[i] += dx * enemies;
            ty[i] += dy * enemies;
          }
        }
      }
      for (let i = 0; i < INT_COLONIES; i++) {
        unitQ14OfInts(tx[i], ty[i], unit);
        out[base + i * 2] = unit[0];
        out[base + i * 2 + 1] = unit[1];
      }
    }
  }
  return out;
}

/**
 * What the claim and apply steps of one tick share: the buffers they reuse,
 * and which cells are free and which hold a bacterium, kept up to date from
 * step to step - see {@link beginIntClaimSteps}.
 */
export class IntPassScratch {
  public readonly claims: Uint8Array;
  public readonly priorities: Uint32Array;
  /** 1 where a bacterium may move to: no wall and nobody there. */
  public readonly free: Uint8Array;
  /** The cells holding a bacterium, in no particular order. */
  public readonly occupied: Int32Array;
  public occupiedCount = 0;
  /** Where a cell stands in {@link occupied} - valid for occupied cells only. */
  public readonly slotOf: Int32Array;
  /** 1 for a cell away from the arena's edges: all eight neighbours exist. */
  public readonly inner: Uint8Array;
  /** The cells claimed this step, each once. */
  public readonly claimed: Int32Array;
  public readonly unit = new Int32Array(2);

  public constructor(width: number, height: number) {
    const cells = width * height;
    this.claims = new Uint8Array(cells);
    this.priorities = new Uint32Array(cells);
    this.free = new Uint8Array(cells);
    this.occupied = new Int32Array(cells);
    this.slotOf = new Int32Array(cells);
    this.claimed = new Int32Array(cells);
    this.inner = new Uint8Array(cells);
    for (let y = 1; y < height - 1; y++) {
      this.inner.fill(1, y * width + 1, (y + 1) * width - 1);
    }
  }

  /**
   * Takes the bacterium in `slot` of {@link occupied} out, its cell left
   * free unless a wall of `mask` covers it. The last bacterium takes the
   * slot: a loop that vacates as it goes walks the slots downwards.
   */
  public vacate(slot: number, mask: Uint8Array): void {
    const cell = this.occupied[slot];
    const last = this.occupied[--this.occupiedCount];
    this.occupied[slot] = last;
    this.slotOf[last] = slot;
    this.free[cell] = (mask[cell] & WALL) === 0 ? 1 : 0;
  }
}

/**
 * Reads which cells of `grid` are free and which hold a bacterium into
 * `scratch`, for the {@link intClaimStep}s that follow on the same state.
 */
export function beginIntClaimSteps(
  grid: IntGrid,
  scratch: IntPassScratch
): void {
  const { state, mask } = grid;
  const { free, occupied, slotOf } = scratch;
  const cells = grid.width * grid.height;
  let count = 0;
  for (let cell = 0; cell < cells; cell++) {
    if (state[cell * 4] !== 0) {
      free[cell] = 0;
      slotOf[cell] = count;
      occupied[count++] = cell;
    } else {
      free[cell] = (mask[cell] & WALL) === 0 ? 1 : 0;
    }
  }
  scratch.occupiedCount = count;
}

/**
 * One claim and apply pair - a step of moving, escaping or dividing - into
 * `out`, a new state unless given, the grid's state left alone. `hunt` is
 * {@link intHunt}'s. It copies and reads the whole grid each call, so it is
 * for single steps (specs, the GPU cross-check); a tick runs its steps with
 * {@link intClaimStep} instead, in place.
 */
export function intClaimAndApply(
  grid: IntGrid,
  u: IntPassUniforms,
  hunt: Int32Array,
  kind: IntKind,
  step: number,
  scratch: IntPassScratch = new IntPassScratch(grid.width, grid.height),
  out: Uint16Array = new Uint16Array(grid.state.length)
): Uint16Array {
  out.set(grid.state);
  const working: IntGrid = { ...grid, state: out };
  beginIntClaimSteps(working, scratch);
  intClaimStep(working, u, hunt, kind, step, scratch);
  return out;
}

/**
 * One claim and apply pair on the grid's state, in place. `scratch` must
 * describe that state: from {@link beginIntClaimSteps}, then kept up to
 * date by every step on it - nothing else may change the state between
 * them, or the steps go wrong without an error. A step leaves `claims` all
 * zero, as the next one needs it.
 *
 * In place is safe: a claimed cell was free, so it is nobody's source, and
 * a bacterium has one intent, so it moves or divides at most once.
 */
export function intClaimStep(
  grid: IntGrid,
  u: IntPassUniforms,
  hunt: Int32Array,
  kind: IntKind,
  step: number,
  scratch: IntPassScratch
): void {
  const { width, height, state, mask } = grid;
  const { claims, priorities, free, occupied, slotOf, claimed, unit } = scratch;
  const inner = scratch.inner;
  const seed = u.seed >>> 0;
  const cellSize = u.cellSize;
  const blocksX = Math.ceil(width / cellSize);
  const effects = u.effects ?? NO_EFFECTS;
  const anyEffects = effects.count > 0;
  const divide = kind === INT_KIND.divide;
  const escape = kind === INT_KIND.escape;
  // The salts of this step - the same for every cell.
  const iceSalt = stepSalt(SALT_ICE, step);
  const cryoSalt = stepSalt(SALT_CRYO, step);
  const escapeSalt = stepSalt(SALT_ESCAPE, step);
  const jitterXSalt = stepSalt(SALT_JITTER_X, step);
  const jitterYSalt = stepSalt(SALT_JITTER_Y, step);
  const octantSalt = stepSalt(SALT_OCTANT, step);
  const axisSalt = stepSalt(SALT_AXIS, step);
  const fallbackSalt = stepSalt(SALT_FALLBACK, step);
  const prioritySalt = stepSalt(SALT_PRIORITY, step);

  const freeAt = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && free[y * width + x] === 1;
  const inEffect = (x: number, y: number, owner: number, weapon: number) =>
    anyEffects && effectOver(effects, x, y, owner, weapon) !== 0;

  const freeNeighbourFrom = (x: number, y: number, salt: number): number => {
    const start = draw(x, y, seed, salt) >>> PICK_OF_8;
    for (let k = 0; k < 8; k++) {
      const i = (start + k) & 7;
      if (freeAt(x + NX[i], y + NY[i])) {
        return i;
      }
    }
    return -1;
  };
  const centred = (x: number, y: number, salt: number) =>
    (draw(x, y, seed, salt) >>> DRAW_TO_Q14) - (ONE >> 1);
  const neighbourIndex = (ox: number, oy: number) => {
    const index = (oy + 1) * 3 + ox + 1;
    return index > 4 ? index - 1 : index;
  };
  /** True when the bacterium on a cell at the arena's edge has a free neighbour. */
  const anyFreeAtEdge = (x: number, y: number): boolean => {
    for (let i = 0; i < 8; i++) {
      if (freeAt(x + NX[i], y + NY[i])) {
        return true;
      }
    }
    return false;
  };

  const moveIntent = (
    x: number,
    y: number,
    cell: number,
    owner: number
  ): number => {
    if (escape) {
      return (mask[cell] & WALL) !== 0
        ? freeNeighbourFrom(x, y, escapeSalt)
        : -1;
    }
    const colony = owner - 1;
    if (step >= u.steps[colony]) {
      return -1;
    }
    const zone = mask[cell] >>> ZONE_BITS;
    if (zone === ZONE_ICE && draw(x, y, seed, iceSalt) < ICE_STAY) {
      return -1;
    }
    if (
      inEffect(x, y, owner, CRYO_PULSE) &&
      draw(x, y, seed, cryoSalt) < CRYO_STAY
    ) {
      return -1;
    }
    let aggression = u.aggression[colony];
    if (zone === ZONE_HEAT) {
      aggression = Math.max(
        aggression,
        Math.min(HEAT_MAX_AGGRESSION, aggression + HEAT_AGGRESSION)
      );
    }
    unit14(
      u.targets[colony * 2] - (x << TARGET_BITS),
      u.targets[colony * 2 + 1] - (y << TARGET_BITS),
      unit
    );
    let dx = unit[0];
    let dy = unit[1];
    const h =
      ((Math.floor(y / cellSize) * blocksX + Math.floor(x / cellSize)) *
        COLONIES +
        colony) *
      2;
    let ex = hunt[h];
    let ey = hunt[h + 1];
    const back = ex * dx + ey * dy;
    if (back < 0) {
      const b = back >> Q;
      ex -= (dx * b) >> Q;
      ey -= (dy * b) >> Q;
    }
    if (ex !== 0 || ey !== 0) {
      dx += ((ex - dx) * aggression) >> Q;
      dy += ((ey - dy) * aggression) >> Q;
    }
    dx += (centred(x, y, jitterXSalt) * u.jitter) >> Q;
    dy += (centred(x, y, jitterYSalt) * u.jitter) >> Q;
    if (dx === 0 && dy === 0) {
      return -1;
    }
    let k = 0;
    let a = 0;
    let b = 0;
    for (let i = 0; i < 8; i++) {
      const hi = (i + 1) & 7;
      const towardsLo = dx * OY[hi] - dy * OX[hi];
      const towardsHi = OX[i] * dy - OY[i] * dx;
      if (towardsHi >= 0 && towardsLo > 0) {
        k = i;
        a = towardsLo;
        b = towardsHi;
        break;
      }
    }
    // Below 2^32 as in the shader's uint, and exact in doubles.
    const roll = draw(x, y, seed, octantSalt) >>> DRAW_TO_Q14;
    const high = roll * (a + b) < b * ONE;
    const octant = high ? (k + 1) & 7 : k;
    if (freeAt(x + OX[octant], y + OY[octant])) {
      return neighbourIndex(OX[octant], OY[octant]);
    }
    const sx = Math.sign(dx);
    const sy = Math.sign(dy);
    const xFirst = draw(x, y, seed, axisSalt) < 0x80000000;
    for (let pass = 0; pass < 2; pass++) {
      const alongX = xFirst === (pass === 0);
      const ox = alongX ? sx : 0;
      const oy = alongX ? 0 : sy;
      if ((ox !== 0 || oy !== 0) && freeAt(x + ox, y + oy)) {
        return neighbourIndex(ox, oy);
      }
    }
    const fallback = draw(x, y, seed, fallbackSalt) >>> PICK_OF_8;
    return freeAt(x + NX[fallback], y + NY[fallback]) ? fallback : -1;
  };

  const divideIntent = (
    x: number,
    y: number,
    cell: number,
    owner: number
  ): number => {
    const ground = mask[cell];
    if ((ground & WALL) !== 0 || state[cell * 4 + 1] < u.divideThreshold) {
      return -1;
    }
    const variant = divideVariant(
      ground >>> ZONE_BITS === ZONE_AGAR,
      inEffect(x, y, owner, AGAR_BLOOM),
      inEffect(x, y, owner, CRYO_PULSE)
    );
    const threshold = u.divideChance[(owner - 1) * VARIANTS + variant];
    if (draw(x, y, seed, SALT_DIVIDE) >= threshold) {
      return -1;
    }
    return freeNeighbourFrom(x, y, SALT_SPOT);
  };

  // The intents once per bacterium (the GPU works them out per reader, to
  // the same result), scattered into the claims: a free cell takes the
  // claimant with the highest draw, on a tie the lowest neighbour index -
  // as the shader's gather loop over i = 0..7 with a strict > does. That
  // makes the claims independent of the order the bacteria are visited in.
  //
  // Every intent is a free neighbour or none, and the draws keep no state,
  // so a bacterium without a free neighbour can skip the work - a shortcut
  // the GPU does not take, to the same result.
  let claimedCount = 0;
  const occupiedCount = scratch.occupiedCount;
  for (let j = 0; j < occupiedCount; j++) {
    const cell = occupied[j];
    // Away from the edges the eight neighbours are read as they lie, and a
    // bacterium packed in needs no more than that - most of a colony.
    if (
      inner[cell] === 1 &&
      (free[cell - width - 1] |
        free[cell - width] |
        free[cell - width + 1] |
        free[cell - 1] |
        free[cell + 1] |
        free[cell + width - 1] |
        free[cell + width] |
        free[cell + width + 1]) ===
        0
    ) {
      continue;
    }
    const y = (cell / width) | 0;
    const x = cell - y * width;
    if (inner[cell] === 0 && !anyFreeAtEdge(x, y)) {
      continue;
    }
    const owner = state[cell * 4];
    const intent = divide
      ? divideIntent(x, y, cell, owner)
      : moveIntent(x, y, cell, owner);
    if (intent < 0) {
      continue;
    }
    const target = cell + NY[intent] * width + NX[intent];
    const priority = draw(x, y, seed, prioritySalt);
    const held = claims[target];
    if (held === 0) {
      claimed[claimedCount++] = target;
    }
    if (
      held === 0 ||
      priority > priorities[target] ||
      (priority === priorities[target] && intent < held - 1)
    ) {
      claims[target] = intent + 1;
      priorities[target] = priority;
    }
  }

  // Everybody stays, but for the claimed cells and the bacteria whose
  // claim won.
  const parentShare = u.parentShare;
  for (let k = 0; k < claimedCount; k++) {
    const target = claimed[k];
    const claim = claims[target] - 1;
    claims[target] = 0;
    const source = target - NY[claim] * width - NX[claim];
    const to = target * 4;
    const from = source * 4;
    state[to] = state[from];
    free[target] = 0;
    if (divide) {
      // A child starts with no food and no record, as the shader's
      // uvec4(mover.r, energy, 0u, 0u).
      const energy = state[from + 1];
      state[to + 1] = energy - mulQ(energy, parentShare);
      state[to + 2] = 0;
      state[to + 3] = 0;
      state[from + 1] = mulQ(energy, parentShare);
      slotOf[target] = scratch.occupiedCount;
      occupied[scratch.occupiedCount++] = target;
    } else {
      state[to + 1] = state[from + 1];
      state[to + 2] = state[from + 2];
      state[to + 3] = state[from + 3];
      state[from] = 0;
      state[from + 1] = 0;
      state[from + 2] = 0;
      state[from + 3] = 0;
      free[source] = (mask[source] & WALL) === 0 ? 1 : 0;
      const slot = slotOf[source];
      occupied[slot] = target;
      slotOf[target] = slot;
    }
  }
}

/** FNV-1a over the texels' 16 bit values - to compare states quickly. */
export function intStateHash(state: ArrayLike<number>): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < state.length; i++) {
    hash = Math.imul(hash ^ (state[i] & 0xffff), 0x01000193) >>> 0;
  }
  return hash;
}

/** The event record's layout, as the shaders' `RECORD_MASK` and the rest. */
export const INT_RECORD = {
  mask: RECORD_MASK,
  loserShift: LOSER_SHIFT,
  poisoned: POISONED,
} as const;

/** Writes one texel - every channel, so a reused buffer keeps nothing stale. */
function texel(
  out: Uint16Array,
  at: number,
  owner: number,
  energy: number,
  food: number,
  record: number
): void {
  out[at] = owner;
  out[at + 1] = energy;
  out[at + 2] = food;
  out[at + 3] = record;
}

/**
 * Starts the frame's record and crushes the bacteria on a wall, lost to
 * nobody - `CRUSH_FRAGMENT`, into `out`.
 */
export function intCrush(
  grid: IntGrid,
  out: Uint16Array = new Uint16Array(grid.state.length)
): Uint16Array {
  const { width, height, state, mask } = grid;
  for (let cell = 0; cell < width * height; cell++) {
    const at = cell * 4;
    const owner = state[at];
    if (owner !== 0 && (mask[cell] & WALL_BIT) !== 0) {
      texel(out, at, 0, 0, 0, owner << LOSER_SHIFT);
    } else {
      texel(out, at, owner, state[at + 1], state[at + 2], 0);
    }
  }
  return out;
}

/** What the combat pass reads besides the state. */
export interface IntCombatUniforms {
  /** The frame seed - see `frameSeed`. */
  seed: number;
  match: IntMatchUniforms;
  /** The attacks, drains and pellets - see `fillIntCombatUniforms`. */
  frame: Pick<IntFrameUniforms, 'attack' | 'drain' | 'pellets' | 'pelletCount'>;
  /** Chebyshev reach of a pellet. */
  pelletRadius: number;
  /** The weapons' effects this frame - none when left out. */
  effects?: IntEffectUniforms;
}

/**
 * Nutrients, combat, regeneration and captures per bacterium -
 * `INT_COMBAT_FRAGMENT`, into `out`, which carries the frame's records.
 * Every bacterium reads the state as it was, as on the GPU.
 */
export function intCombat(
  grid: IntGrid,
  u: IntCombatUniforms,
  out: Uint16Array = new Uint16Array(grid.state.length)
): Uint16Array {
  const { width, height, state } = grid;
  // An empty cell keeps its texel as it is.
  out.set(state);
  const cells = new Int32Array(width * height);
  let count = 0;
  for (let cell = 0; cell < cells.length; cell++) {
    if (state[cell * 4] !== 0) {
      cells[count++] = cell;
    }
  }
  intCombatCells(grid, u, cells, count, out, false);
  return out;
}

/**
 * {@link intCombat} for the first `count` of `cells`, each holding a
 * bacterium, and no other cell: the texel of each into `out` - at its
 * cell's place in a state, or `packed`, four values per bacterium in the
 * order of `cells`, for a caller that writes them back into the state it
 * read (see `IntSparseTick`). `out` must not be the grid's state: every
 * bacterium reads the state as it was.
 */
export function intCombatCells(
  grid: IntGrid,
  u: IntCombatUniforms,
  cells: Int32Array,
  count: number,
  out: Uint16Array,
  packed: boolean
): void {
  const { width, height, state, mask } = grid;
  const { match, frame } = u;
  const seed = u.seed >>> 0;
  const effects = u.effects ?? NO_EFFECTS;
  const anyEffects = effects.count > 0;
  const effectOwner = (x: number, y: number, owner: number, weapon: number) =>
    anyEffects ? effectOver(effects, x, y, owner, weapon) : 0;
  const { attack, drain, pellets: pelletUniforms, pelletCount } = frame;
  const pelletRadius = u.pelletRadius;
  if (pelletCount > INT_PELLETS) {
    throw new RangeError(
      `Combat takes ${INT_PELLETS} pellets, not ${pelletCount}`
    );
  }
  const around = neighbourOffsets(width);
  const strength = new Int32Array(COLONIES);
  // The pellets within reach of each column and of each row, a bit each: a
  // cell is in reach of those in both - the Chebyshev distance.
  const pelletsOverColumn = new Int32Array(width);
  const pelletsOverRow = new Int32Array(height);
  for (let i = 0; i < pelletCount; i++) {
    const p = i * 3;
    if (pelletUniforms[p + 2] > 0) {
      markReach(pelletsOverColumn, pelletUniforms[p], pelletRadius, 1 << i);
      markReach(pelletsOverRow, pelletUniforms[p + 1], pelletRadius, 1 << i);
    }
  }
  for (let j = 0; j < count; j++) {
    const cell = cells[j];
    const y = (cell / width) | 0;
    const x = cell - y * width;
    const inner = y > 0 && y < height - 1;
    const from = cell * 4;
    const at = packed ? j * 4 : from;
    const owner = state[from];
    // An enemy's phages turn a share of the bacteria in their circle.
    const phage = effectOwner(x, y, owner, PHAGE_STRIKE);
    if (phage !== 0 && draw(x, y, seed, SALT_PHAGE) < PHAGE_CONVERT) {
      texel(out, at, phage, state[from + 1], 0, phage | (owner << LOSER_SHIFT));
      continue;
    }
    let own = 0;
    let enemy = 0;
    for (let i = 0; i < COLONIES; i++) {
      strength[i] = 0;
    }
    const interior = inner && x > 0 && x < width - 1;
    // The neighbours' energy counts in a fight only: with no enemy around
    // there is no pressure, whatever the own colony holds - and most
    // bacteria have none around.
    let fight = !interior;
    for (let i = 0; !fight && i < 8; i++) {
      const other = state[(cell + around[i]) * 4];
      fight = other !== 0 && other !== owner;
    }
    for (let i = 0; fight && i < 8; i++) {
      let n: number;
      if (interior) {
        n = (cell + around[i]) * 4;
      } else {
        const nx = x + NX[i];
        const ny = y + NY[i];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
          continue;
        }
        n = (ny * width + nx) * 4;
      }
      const other = state[n];
      if (other === 0) {
        continue;
      }
      if (other === owner) {
        own += state[n + 1];
      } else {
        const hit = mulShift(attack[other - 1], state[n + 1], Q);
        enemy += hit;
        strength[other - 1] += hit;
      }
    }

    const pellets = bitCount(pelletsOverColumn[x] & pelletsOverRow[y]);
    let energy =
      state[from + 1] + state[from + 2] + match.nutrientStep * pellets;
    const antibiotic = mask[cell] >>> ZONE_BITS === ZONE_ANTIBIOTIC;
    if (antibiotic) {
      energy -= match.antibioticStep;
    }
    const toxic = effectOwner(x, y, owner, TOXIN_BOMB) !== 0;
    if (toxic) {
      energy -= match.toxinStep;
    }
    const poisoned = antibiotic || toxic;
    const frozen = effectOwner(x, y, owner, CRYO_PULSE) !== 0;
    const pressure =
      enemy > 0
        ? enemy +
          match.frontlinePressure -
          mulShift(own, match.defenceFactor, Q)
        : 0;
    if (pressure > 0) {
      energy -= mulShift(pressure, drain[owner - 1], DRAIN_BITS);
    } else if (energy < match.maxEnergy && !poisoned && !frozen) {
      energy = Math.min(match.maxEnergy, energy + match.regenStep);
    }
    if (energy > match.maxEnergy) {
      energy = Math.min(
        match.superMaxEnergy,
        Math.max(match.maxEnergy, energy - match.overchargeDecayStep)
      );
    }

    if (energy > 0) {
      texel(out, at, owner, energy, 0, 0);
      continue;
    }
    // The strongest attacker - on a tie the first.
    let winner = 0;
    let most = 0;
    for (let i = 0; i < COLONIES; i++) {
      if (strength[i] > most) {
        winner = i + 1;
        most = strength[i];
      }
    }
    if (winner === 0 && poisoned) {
      texel(out, at, 0, 0, 0, (owner << LOSER_SHIFT) | POISONED);
    } else if (winner === 0 || winner === owner) {
      texel(out, at, owner, Math.min(match.maxEnergy, match.regenStep), 0, 0);
    } else if (draw(x, y, seed, SALT_CONSUME) < match.consumeChance) {
      texel(out, at, 0, 0, 0, winner | (owner << LOSER_SHIFT));
    } else {
      texel(
        out,
        at,
        winner,
        match.captureEnergy,
        0,
        winner | (owner << LOSER_SHIFT)
      );
    }
  }
}

/**
 * The food a kill leaves, in the captured cell and in the killers around it
 * - `INT_FEED_FRAGMENT`, into `out`.
 */
export function intFeed(
  grid: IntGrid,
  feed: number,
  out: Uint16Array = new Uint16Array(grid.state.length)
): Uint16Array {
  const { width, height, state } = grid;
  const cells = width * height;
  // Every cell first gets the food of its own record; the kills, which are
  // few, then feed the bacteria of their killer around them - the same sum
  // as the shader's gather over the neighbours.
  const kills: number[] = [];
  const ownFood = Math.min(feed, 0xffff);
  for (let cell = 0; cell < cells; cell++) {
    const at = cell * 4;
    const record = state[at + 3];
    const killed = (record & RECORD_MASK) !== 0;
    texel(out, at, state[at], state[at + 1], killed ? ownFood : 0, record);
    if (killed) {
      kills.push(cell);
    }
  }
  for (const cell of kills) {
    const killer = state[cell * 4 + 3] & RECORD_MASK;
    const y = (cell / width) | 0;
    const x = cell - y * width;
    for (let i = 0; i < 8; i++) {
      const nx = x + NX[i];
      const ny = y + NY[i];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
        continue;
      }
      const at = (ny * width + nx) * 4;
      if (out[at] === killer) {
        // Each addition capped, which caps the sum the same way.
        out[at + 2] = Math.min(out[at + 2] + feed, 0xffff);
      }
    }
  }
  return out;
}
