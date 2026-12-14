import { isObject } from '@wolsok/feat-shared-bacteria-engine/guards';

/** The two seats a device plays with: the left and the right player. */
export type Seat = 'left' | 'right';
export const SEATS: readonly Seat[] = ['left', 'right'];

/** The actions that steer a crosshair, one per direction. */
export type SteeringAction = 'up' | 'down' | 'left' | 'right';
export const STEERING_ACTIONS: readonly SteeringAction[] = [
  'up',
  'down',
  'left',
  'right',
];

/** What a player does with an input. */
export type ControlAction = SteeringAction | 'boost' | 'weapon';
export const CONTROL_ACTIONS: readonly ControlAction[] = [
  ...STEERING_ACTIONS,
  'boost',
  'weapon',
];

/**
 * A mouse button other than the left one, which drags the crosshair:
 * the middle, right, back and forward buttons, by `PointerEvent.button`.
 */
export type MouseInput = 'Mouse1' | 'Mouse2' | 'Mouse3' | 'Mouse4';

/**
 * An input an action is bound to: a key by its physical position
 * (`KeyboardEvent.code`, such as `KeyW` or `ShiftRight`) or a
 * {@link MouseInput}.
 */
export type ControlInput = string;

export type SeatBindings = Readonly<Record<ControlAction, ControlInput>>;
/** The bindings of both seats - each input bound to one action at most. */
export type ControlBindingsTable = Readonly<Record<Seat, SeatBindings>>;

/** One action of one seat. */
export interface BindingSlot {
  readonly seat: Seat;
  readonly action: ControlAction;
}

/**
 * The bindings the game shipped with: W A S D, Space and E for the left
 * player, the arrow keys, Enter and the right Shift for the right one.
 */
export const DEFAULT_CONTROL_BINDINGS: ControlBindingsTable = {
  left: {
    up: 'KeyW',
    down: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    boost: 'Space',
    weapon: 'KeyE',
  },
  right: {
    up: 'ArrowUp',
    down: 'ArrowDown',
    left: 'ArrowLeft',
    right: 'ArrowRight',
    boost: 'Enter',
    weapon: 'ShiftRight',
  },
};

/**
 * The keys the game answers itself: P pauses, F toggles fullscreen, Escape
 * backs out and Tab moves the focus. A bound key wins over a P or F the
 * layout prints on it at the stage.
 */
const RESERVED_CODES: ReadonlySet<string> = new Set([
  'KeyP',
  'KeyF',
  'Escape',
  'Tab',
]);

/**
 * The input a key's code stands for: the number pad's Enter is Enter, as
 * both always boosted the right player.
 */
export function keyInput(code: string): ControlInput {
  return code === 'NumpadEnter' ? 'Enter' : code;
}

const MOUSE_INPUTS: readonly MouseInput[] = [
  'Mouse1',
  'Mouse2',
  'Mouse3',
  'Mouse4',
];

/** The input of a pointer's button, null for the left one and the unknown. */
export function mouseInput(button: number): MouseInput | null {
  return MOUSE_INPUTS[button - 1] ?? null;
}

/**
 * True where a mouse button's pointerdown may be cancelled: not for the
 * back and forward buttons, whose navigation is kept off on their mouseup,
 * which a cancelled pointerdown would never send.
 */
export function cancelsOnPointerDown(input: MouseInput): boolean {
  return input !== 'Mouse3' && input !== 'Mouse4';
}

/** The `PointerEvent.buttons` bit of each {@link MouseInput}. */
const BUTTON_BITS: Readonly<Record<MouseInput, number>> = {
  Mouse1: 4,
  Mouse2: 2,
  Mouse3: 8,
  Mouse4: 16,
};

/** True when `buttons` (`PointerEvent.buttons`) holds the input down. */
export function isHeld(input: MouseInput, buttons: number): boolean {
  return (buttons & BUTTON_BITS[input]) !== 0;
}

export function isMouseInput(input: ControlInput): input is MouseInput {
  return (MOUSE_INPUTS as readonly string[]).includes(input);
}

export function isSteeringAction(
  action: ControlAction
): action is SteeringAction {
  return (STEERING_ACTIONS as readonly string[]).includes(action);
}

/** A `KeyboardEvent.code` is a name of letters and digits. */
const KEY_CODE = /^[A-Za-z][A-Za-z0-9]{0,31}$/;
/** Codes that name no one key: a key the browser cannot place, Fn. */
const NO_KEY: ReadonlySet<string> = new Set(['Unidentified', 'Fn', 'FnLock']);

/** True for an input the action may be bound to. */
function fits(action: ControlAction, input: unknown): input is ControlInput {
  return (
    typeof input === 'string' &&
    KEY_CODE.test(input) &&
    !NO_KEY.has(input) &&
    !RESERVED_CODES.has(input) &&
    !(isMouseInput(input) && isSteeringAction(action))
  );
}

/** The seat and action an input is bound to, null for an unbound input. */
export function bindingAt(
  table: ControlBindingsTable,
  input: ControlInput
): BindingSlot | null {
  for (const seat of SEATS) {
    for (const action of CONTROL_ACTIONS) {
      if (table[seat][action] === input) {
        return { seat, action };
      }
    }
  }
  return null;
}

/** Why an input was not bound. */
export type RebindRefusal =
  | 'reserved'
  | 'mouse-steering'
  /** The swap would hand this action's mouse button to a steering action. */
  | 'mouse-swap'
  | 'invalid';

export type RebindResult =
  | {
      readonly ok: true;
      readonly table: ControlBindingsTable;
      /** The action that held the input and now has the old one, if any. */
      readonly swapped: (BindingSlot & { readonly input: ControlInput }) | null;
    }
  | { readonly ok: false; readonly reason: RebindRefusal };

/**
 * Binds an input to an action. When another action holds it, the two swap
 * - that one takes the input this one had - so no action is ever left
 * without an input.
 */
export function rebind(
  table: ControlBindingsTable,
  slot: BindingSlot,
  input: ControlInput
): RebindResult {
  const refusal = refusalOf(slot.action, input);
  if (refusal !== null) {
    return { ok: false, reason: refusal };
  }
  const previous = table[slot.seat][slot.action];
  if (previous === input) {
    return { ok: true, table, swapped: null };
  }
  const holder = bindingAt(table, input);
  if (holder !== null && refusalOf(holder.action, previous) !== null) {
    return { ok: false, reason: 'mouse-swap' };
  }
  let next = withBinding(table, slot, input);
  if (holder !== null) {
    next = withBinding(next, holder, previous);
  }
  return {
    ok: true,
    table: next,
    swapped: holder === null ? null : { ...holder, input: previous },
  };
}

function refusalOf(
  action: ControlAction,
  input: ControlInput
): RebindRefusal | null {
  if (fits(action, input)) {
    return null;
  }
  if (RESERVED_CODES.has(input)) {
    return 'reserved';
  }
  return isMouseInput(input) ? 'mouse-steering' : 'invalid';
}

function withBinding(
  table: ControlBindingsTable,
  { seat, action }: BindingSlot,
  input: ControlInput
): ControlBindingsTable {
  return { ...table, [seat]: { ...table[seat], [action]: input } };
}

/**
 * The bindings a stored entry stands for, undefined for one that is no
 * table. Each valid entry is kept; a missing or invalid one, or a second
 * holder of an input, takes its default - and when that default is taken
 * too, the whole table is the defaults, as nothing else keeps every input
 * bound once.
 */
export function parseControlBindings(
  stored: unknown
): ControlBindingsTable | undefined {
  if (!isObject(stored) || Array.isArray(stored)) {
    return undefined;
  }
  const taken = new Set<ControlInput>();
  const parsed: Partial<Record<Seat, Partial<Record<ControlAction, string>>>> =
    {};
  const pending: BindingSlot[] = [];
  for (const seat of SEATS) {
    const entries = stored[seat];
    parsed[seat] = {};
    for (const action of CONTROL_ACTIONS) {
      const input = isObject(entries) ? entries[action] : undefined;
      if (fits(action, input) && !taken.has(input)) {
        parsed[seat][action] = input;
        taken.add(input);
      } else {
        pending.push({ seat, action });
      }
    }
  }
  for (const { seat, action } of pending) {
    const fallback = DEFAULT_CONTROL_BINDINGS[seat][action];
    if (taken.has(fallback)) {
      return DEFAULT_CONTROL_BINDINGS;
    }
    (parsed[seat] as Record<ControlAction, string>)[action] = fallback;
    taken.add(fallback);
  }
  return parsed as ControlBindingsTable;
}

/** True when both tables bind every action to the same input. */
export function sameBindings(
  a: ControlBindingsTable,
  b: ControlBindingsTable
): boolean {
  return SEATS.every((seat) =>
    CONTROL_ACTIONS.every((action) => a[seat][action] === b[seat][action])
  );
}
