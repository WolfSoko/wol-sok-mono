import {
  bindingAt,
  CONTROL_ACTIONS,
  DEFAULT_CONTROL_BINDINGS,
  cancelsOnPointerDown,
  isHeld,
  keyInput,
  mouseInput,
  parseControlBindings,
  rebind,
  sameBindings,
  SEATS,
  type ControlBindingsTable,
} from './control-bindings';

describe('control bindings', () => {
  describe('the defaults', () => {
    it("are today's keys for the left seat", () => {
      expect(DEFAULT_CONTROL_BINDINGS.left).toEqual({
        up: 'KeyW',
        down: 'KeyS',
        left: 'KeyA',
        right: 'KeyD',
        boost: 'Space',
        weapon: 'KeyE',
      });
    });

    it("are today's keys for the right seat", () => {
      expect(DEFAULT_CONTROL_BINDINGS.right).toEqual({
        up: 'ArrowUp',
        down: 'ArrowDown',
        left: 'ArrowLeft',
        right: 'ArrowRight',
        boost: 'Enter',
        weapon: 'ShiftRight',
      });
    });

    it('bind every input once', () => {
      const inputs = SEATS.flatMap((seat) =>
        CONTROL_ACTIONS.map((action) => DEFAULT_CONTROL_BINDINGS[seat][action])
      );

      expect(new Set(inputs).size).toBe(inputs.length);
    });
  });

  describe('bindingAt', () => {
    it('finds the seat and action an input is bound to', () => {
      expect(bindingAt(DEFAULT_CONTROL_BINDINGS, 'ShiftRight')).toEqual({
        seat: 'right',
        action: 'weapon',
      });
      expect(bindingAt(DEFAULT_CONTROL_BINDINGS, 'KeyA')).toEqual({
        seat: 'left',
        action: 'left',
      });
    });

    it('finds nothing for an unbound input', () => {
      expect(bindingAt(DEFAULT_CONTROL_BINDINGS, 'ShiftLeft')).toBeNull();
      expect(bindingAt(DEFAULT_CONTROL_BINDINGS, 'Mouse2')).toBeNull();
    });
  });

  describe('keyInput', () => {
    it("takes the number pad's Enter for Enter", () => {
      expect(keyInput('NumpadEnter')).toBe('Enter');
      expect(keyInput('KeyW')).toBe('KeyW');
    });
  });

  describe('mouseInput', () => {
    it('names the middle, right, back and forward buttons', () => {
      expect([1, 2, 3, 4].map(mouseInput)).toEqual([
        'Mouse1',
        'Mouse2',
        'Mouse3',
        'Mouse4',
      ]);
    });

    it('leaves the left button to the crosshair', () => {
      expect(mouseInput(0)).toBeNull();
      expect(mouseInput(5)).toBeNull();
    });
  });

  describe('the reserved keys', () => {
    it('keep pause, fullscreen, Escape and Tab', () => {
      for (const code of ['KeyP', 'KeyF', 'Escape', 'Tab']) {
        expect(
          rebind(DEFAULT_CONTROL_BINDINGS, { seat: 'left', action: 'up' }, code)
        ).toEqual({ ok: false, reason: 'reserved' });
      }
    });
  });

  describe('the mouse buttons', () => {
    it("read as held from the pointer event's buttons", () => {
      expect(isHeld('Mouse2', 3)).toBe(true);
      expect(isHeld('Mouse1', 3)).toBe(false);
      expect(isHeld('Mouse4', 16)).toBe(true);
    });

    it('leave the back and forward buttons their pointerdown', () => {
      expect(cancelsOnPointerDown('Mouse2')).toBe(true);
      expect(cancelsOnPointerDown('Mouse3')).toBe(false);
      expect(cancelsOnPointerDown('Mouse4')).toBe(false);
    });
  });

  describe('rebind', () => {
    it('binds a free key', () => {
      const result = rebind(
        DEFAULT_CONTROL_BINDINGS,
        { seat: 'left', action: 'weapon' },
        'KeyQ'
      );

      expect(result).toEqual({
        ok: true,
        table: {
          ...DEFAULT_CONTROL_BINDINGS,
          left: { ...DEFAULT_CONTROL_BINDINGS.left, weapon: 'KeyQ' },
        },
        swapped: null,
      });
    });

    it('swaps with the action that held the key, across seats', () => {
      const result = rebind(
        DEFAULT_CONTROL_BINDINGS,
        { seat: 'left', action: 'weapon' },
        'ShiftRight'
      );

      expect(result.ok && result.table.left.weapon).toBe('ShiftRight');
      expect(result.ok && result.table.right.weapon).toBe('KeyE');
      expect(result.ok && result.swapped).toEqual({
        seat: 'right',
        action: 'weapon',
        input: 'KeyE',
      });
    });

    it('swaps within one seat', () => {
      const result = rebind(
        DEFAULT_CONTROL_BINDINGS,
        { seat: 'left', action: 'up' },
        'KeyS'
      );

      expect(result.ok && result.table.left).toMatchObject({
        up: 'KeyS',
        down: 'KeyW',
      });
    });

    it('changes nothing for the key the action already has', () => {
      expect(
        rebind(DEFAULT_CONTROL_BINDINGS, { seat: 'left', action: 'up' }, 'KeyW')
      ).toEqual({ ok: true, table: DEFAULT_CONTROL_BINDINGS, swapped: null });
    });

    it('binds a mouse button to boost and weapon', () => {
      const result = rebind(
        DEFAULT_CONTROL_BINDINGS,
        { seat: 'right', action: 'boost' },
        'Mouse2'
      );

      expect(result.ok && result.table.right.boost).toBe('Mouse2');
    });

    it('refuses a mouse button for steering', () => {
      expect(
        rebind(
          DEFAULT_CONTROL_BINDINGS,
          { seat: 'left', action: 'up' },
          'Mouse1'
        )
      ).toEqual({ ok: false, reason: 'mouse-steering' });
    });

    it('refuses a swap that would put a mouse button on steering', () => {
      const mouseBoost = rebind(
        DEFAULT_CONTROL_BINDINGS,
        { seat: 'left', action: 'boost' },
        'Mouse2'
      );
      const table = mouseBoost.ok ? mouseBoost.table : DEFAULT_CONTROL_BINDINGS;

      expect(rebind(table, { seat: 'left', action: 'boost' }, 'KeyW')).toEqual({
        ok: false,
        reason: 'mouse-swap',
      });
    });

    it('refuses a reserved key', () => {
      expect(
        rebind(DEFAULT_CONTROL_BINDINGS, { seat: 'left', action: 'up' }, 'KeyF')
      ).toEqual({ ok: false, reason: 'reserved' });
    });

    it('refuses what is no input', () => {
      for (const input of ['', 'Unidentified']) {
        expect(
          rebind(
            DEFAULT_CONTROL_BINDINGS,
            { seat: 'left', action: 'up' },
            input
          )
        ).toEqual({ ok: false, reason: 'invalid' });
      }
    });
  });

  describe('parseControlBindings', () => {
    const custom: ControlBindingsTable = {
      left: { ...DEFAULT_CONTROL_BINDINGS.left, weapon: 'Mouse2' },
      right: { ...DEFAULT_CONTROL_BINDINGS.right, up: 'Numpad8' },
    };

    it('reads what was stored', () => {
      expect(parseControlBindings(copy(custom))).toEqual(custom);
    });

    it('cannot read what is no table', () => {
      expect(parseControlBindings(null)).toBeUndefined();
      expect(parseControlBindings('KeyW')).toBeUndefined();
      expect(parseControlBindings([])).toBeUndefined();
    });

    it('fills a missing seat or action with its default', () => {
      expect(parseControlBindings({ left: { weapon: 'KeyQ' } })).toEqual({
        left: { ...DEFAULT_CONTROL_BINDINGS.left, weapon: 'KeyQ' },
        right: DEFAULT_CONTROL_BINDINGS.right,
      });
    });

    it('replaces an invalid entry by its default', () => {
      expect(
        parseControlBindings({
          left: { up: 42, down: 'KeyP', left: 'Mouse1', boost: 'no code!' },
        })
      ).toEqual(DEFAULT_CONTROL_BINDINGS);
    });

    it('gives a duplicate its default where that is free', () => {
      expect(
        parseControlBindings({
          left: { weapon: 'KeyQ' },
          right: { weapon: 'KeyQ' },
        })
      ).toEqual({
        left: { ...DEFAULT_CONTROL_BINDINGS.left, weapon: 'KeyQ' },
        right: DEFAULT_CONTROL_BINDINGS.right,
      });
    });

    it('falls back to the defaults when a duplicate has nowhere to go', () => {
      expect(
        parseControlBindings({
          left: { boost: 'KeyE', weapon: 'KeyE' },
        })
      ).toEqual(DEFAULT_CONTROL_BINDINGS);
    });
  });

  describe('sameBindings', () => {
    it('compares every binding', () => {
      const changed = rebind(
        DEFAULT_CONTROL_BINDINGS,
        { seat: 'right', action: 'weapon' },
        'KeyL'
      );

      expect(
        sameBindings(DEFAULT_CONTROL_BINDINGS, copy(DEFAULT_CONTROL_BINDINGS))
      ).toBe(true);
      expect(
        changed.ok && sameBindings(DEFAULT_CONTROL_BINDINGS, changed.table)
      ).toBe(false);
    });
  });
});

/** A deep copy, as storage hands it back. */
function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
