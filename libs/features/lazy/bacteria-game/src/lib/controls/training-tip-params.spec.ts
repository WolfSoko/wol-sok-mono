import {
  type ControlBindingsTable,
  DEFAULT_CONTROL_BINDINGS,
} from './control-bindings';
import { trainingTipParams } from './training-tip-params';

describe('trainingTipParams (#3327)', () => {
  const t = (key: string) => `<${key}>`;

  function withLeft(
    change: Partial<ControlBindingsTable['left']>
  ): ControlBindingsTable {
    return {
      ...DEFAULT_CONTROL_BINDINGS,
      left: { ...DEFAULT_CONTROL_BINDINGS.left, ...change },
    };
  }

  it('names the default keys: W A S D, the arrow keys and Space', () => {
    expect(trainingTipParams(DEFAULT_CONTROL_BINDINGS, undefined, t)).toEqual({
      steerLeft: 'W A S D',
      steerRight: '<trainingTips.arrows>',
      boost: '<controls.keys.Space>',
    });
  });

  it("names the left seat's steering as rebound", () => {
    const table = withLeft({ up: 'KeyI', left: 'KeyJ', down: 'KeyK' });

    expect(trainingTipParams(table, undefined, t).steerLeft).toBe('I J K D');
  });

  it("names the right seat's steering key by key once it is not the arrows", () => {
    const table: ControlBindingsTable = {
      ...DEFAULT_CONTROL_BINDINGS,
      right: { ...DEFAULT_CONTROL_BINDINGS.right, up: 'Numpad8' },
    };

    expect(trainingTipParams(table, undefined, t).steerRight).toBe(
      'Num 8 ← ↓ →'
    );
  });

  it("names the left seat's boost as rebound, a key or a mouse button", () => {
    expect(
      trainingTipParams(withLeft({ boost: 'KeyQ' }), undefined, t).boost
    ).toBe('Q');
    expect(
      trainingTipParams(withLeft({ boost: 'Mouse2' }), undefined, t).boost
    ).toBe('<controls.keys.Mouse2>');
  });

  it("shows the keys as the keyboard's layout prints them", () => {
    const azerty = new Map([
      ['KeyW', 'z'],
      ['KeyA', 'q'],
    ]);

    expect(
      trainingTipParams(DEFAULT_CONTROL_BINDINGS, azerty, t).steerLeft
    ).toBe('Z Q S D');
  });
});
