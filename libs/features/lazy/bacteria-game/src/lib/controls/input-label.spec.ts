import { controls } from '../i18n/texts/en/controls';
import { DEFAULT_CONTROL_BINDINGS } from './control-bindings';
import { inputLabel, inputText, steeringText } from './input-label';

describe('inputLabel', () => {
  it('names every input the texts name, by its text', () => {
    for (const code of Object.keys(controls.keys)) {
      expect(inputLabel(code)).toEqual({ key: `controls.keys.${code}` });
    }
  });

  it('shows a letter or digit key as a US layout prints it', () => {
    expect(inputLabel('KeyW')).toEqual({ text: 'W' });
    expect(inputLabel('Digit7')).toEqual({ text: '7' });
  });

  it("takes the layout's letter where the browser knows it", () => {
    const azerty = new Map([['KeyW', 'z']]);

    expect(inputLabel('KeyW', azerty)).toEqual({ text: 'Z' });
    expect(inputLabel('KeyE', azerty)).toEqual({ text: 'E' });
  });

  it('draws the arrow keys as arrows', () => {
    expect(
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].map((code) =>
        inputLabel(code)
      )
    ).toEqual([{ text: '↑' }, { text: '↓' }, { text: '←' }, { text: '→' }]);
  });

  it('names the number pad', () => {
    expect(inputLabel('Numpad8')).toEqual({ text: 'Num 8' });
    expect(inputLabel('NumpadAdd')).toEqual({ text: 'Num +' });
  });

  it('translates the special keys and the mouse buttons', () => {
    expect(inputLabel('Space')).toEqual({ key: 'controls.keys.Space' });
    expect(inputLabel('ShiftRight')).toEqual({
      key: 'controls.keys.ShiftRight',
    });
    expect(inputLabel('Mouse2')).toEqual({ key: 'controls.keys.Mouse2' });
  });

  it('shows the code of a key it has no name for', () => {
    expect(inputLabel('IntlBackslash')).toEqual({ text: 'IntlBackslash' });
  });

  it("prefers the layout's sign for a punctuation key", () => {
    expect(inputLabel('BracketLeft', new Map([['BracketLeft', 'ü']]))).toEqual({
      text: 'Ü',
    });
  });
});

describe('inputText', () => {
  const t = (key: string) => `<${key}>`;

  it('translates a named input', () => {
    expect(inputText('Space', undefined, t)).toBe('<controls.keys.Space>');
  });

  it('shows a key as printed', () => {
    expect(inputText('KeyW', new Map([['KeyW', 'z']]), t)).toBe('Z');
  });
});

describe('steeringText', () => {
  const t = (key: string) => `<${key}>`;

  it('reads W A S D in that order', () => {
    expect(
      steeringText(
        DEFAULT_CONTROL_BINDINGS.left,
        undefined,
        t,
        'help.keyboard.arrows'
      )
    ).toBe('W A S D');
  });

  it('names the arrow keys in words', () => {
    expect(
      steeringText(
        DEFAULT_CONTROL_BINDINGS.right,
        undefined,
        t,
        'help.keyboard.arrows'
      )
    ).toBe('<help.keyboard.arrows>');
  });

  it('lists rebound keys one by one', () => {
    expect(
      steeringText(
        { ...DEFAULT_CONTROL_BINDINGS.right, up: 'Numpad8' },
        undefined,
        t,
        'help.keyboard.arrows'
      )
    ).toBe('Num 8 ← ↓ →');
  });
});
