import { createPlayer, type Player } from '@wolsok/feat-shared-bacteria-engine';
import {
  type ControlBindingsTable,
  DEFAULT_CONTROL_BINDINGS,
  rebind,
} from './control-bindings';
import { firedBy, seatsOf, steeringSets } from './seat-input';

describe('seatsOf', () => {
  it('gives each of two humans their own seat', () => {
    expect([seatsOf(0, 2), seatsOf(1, 2)]).toEqual([['left'], ['right']]);
  });

  it('gives a single human both seats', () => {
    expect(seatsOf(0, 1)).toEqual(['left', 'right']);
  });
});

describe('firedBy', () => {
  /** The human an input fires the action for, null for none. */
  function humanForInput(
    humans: readonly Player[],
    table: ControlBindingsTable,
    input: string,
    action: 'boost' | 'weapon'
  ): Player | null {
    const fired = firedBy(humans, table, input);
    return fired?.action === action ? fired.human : null;
  }

  const left = { ...createPlayer({ id: 0 }), weapon: 'toxin-bomb' as const };
  const right = { ...createPlayer({ id: 1 }), weapon: 'cryo-pulse' as const };
  const table = DEFAULT_CONTROL_BINDINGS;

  it('hands each seat its boost key, by the humans in order', () => {
    expect(humanForInput([left, right], table, 'Space', 'boost')).toBe(left);
    expect(humanForInput([left, right], table, 'Enter', 'boost')).toBe(right);
  });

  it('hands E to the first human and the right Shift to the second', () => {
    expect(humanForInput([left, right], table, 'KeyE', 'weapon')).toBe(left);
    expect(humanForInput([left, right], table, 'ShiftRight', 'weapon')).toBe(
      right
    );
  });

  it("gives both seats' keys to a single human", () => {
    expect(humanForInput([left], table, 'Enter', 'boost')).toBe(left);
    expect(humanForInput([left], table, 'ShiftRight', 'weapon')).toBe(left);
  });

  it('leaves the weapon key alone for a human who carries no weapon', () => {
    const plain = createPlayer({ id: 1 });

    expect(
      humanForInput([left, plain], table, 'ShiftRight', 'weapon')
    ).toBeNull();
    expect(humanForInput([plain], table, 'KeyE', 'weapon')).toBeNull();
    expect(humanForInput([plain], table, 'Space', 'boost')).toBe(plain);
  });

  it('answers only for the action the input is bound to', () => {
    expect(humanForInput([left, right], table, 'Space', 'weapon')).toBeNull();
    expect(humanForInput([left, right], table, 'KeyE', 'boost')).toBeNull();
    expect(
      humanForInput([left, right], table, 'ShiftLeft', 'weapon')
    ).toBeNull();
    expect(humanForInput([], table, 'KeyE', 'weapon')).toBeNull();
  });

  it('follows a rebound input', () => {
    const result = rebind(table, { seat: 'right', action: 'boost' }, 'Mouse2');
    const rebound = result.ok ? result.table : table;

    expect(humanForInput([left, right], rebound, 'Mouse2', 'boost')).toBe(
      right
    );
    expect(humanForInput([left, right], rebound, 'Enter', 'boost')).toBeNull();
  });
});

describe('steeringSets', () => {
  it('maps each seat’s steering keys to a direction', () => {
    const { left: leftSet, right: rightSet } = steeringSets(
      DEFAULT_CONTROL_BINDINGS
    );

    expect(Object.fromEntries(leftSet)).toEqual({
      KeyW: { x: 0, y: -1 },
      KeyS: { x: 0, y: 1 },
      KeyA: { x: -1, y: 0 },
      KeyD: { x: 1, y: 0 },
    });
    expect(rightSet.get('ArrowRight')).toEqual({ x: 1, y: 0 });
  });

  it('follows a rebound steering key', () => {
    const result = rebind(
      DEFAULT_CONTROL_BINDINGS,
      { seat: 'right', action: 'up' },
      'Numpad8'
    );
    const { right: rightSet } = steeringSets(
      result.ok ? result.table : DEFAULT_CONTROL_BINDINGS
    );

    expect(rightSet.get('Numpad8')).toEqual({ x: 0, y: -1 });
    expect(rightSet.has('ArrowUp')).toBe(false);
  });
});
