import { inputLabel, inputText } from './input-label';

describe('inputLabel', () => {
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
