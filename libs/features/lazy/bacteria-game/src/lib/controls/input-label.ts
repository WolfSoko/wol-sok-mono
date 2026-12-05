import type { TranslationKey } from '../i18n/game-texts';
import type { controls } from '../i18n/texts/en/controls';
import {
  type ControlInput,
  DEFAULT_CONTROL_BINDINGS,
  type SeatBindings,
} from './control-bindings';

/** How a binding's input is shown: a literal text, or a text to translate. */
export type InputLabel =
  | { readonly text: string }
  | { readonly key: TranslationKey };

/**
 * What the keyboard's layout puts on a key, by `KeyboardEvent.code` - the
 * map `navigator.keyboard.getLayoutMap()` answers where the browser has it.
 */
export type KeyboardLayout = ReadonlyMap<string, string>;

/**
 * The inputs whose name is a word of the active language: those the
 * texts name (`controls.keys`), the mouse buttons among them.
 */
type NamedInput = keyof typeof controls.keys;
/**
 * The keys of `controls.keys`, named here rather than read from the texts:
 * a value import would pull the texts into this file's chunk, which every
 * text change then renamed (#3342). The record type fails to compile when
 * a key is missing or unknown.
 */
const NAMED: Readonly<Record<NamedInput, true>> = {
  Space: true,
  Enter: true,
  ShiftLeft: true,
  ShiftRight: true,
  ControlLeft: true,
  ControlRight: true,
  AltLeft: true,
  AltRight: true,
  MetaLeft: true,
  MetaRight: true,
  Backspace: true,
  CapsLock: true,
  Mouse1: true,
  Mouse2: true,
  Mouse3: true,
  Mouse4: true,
};
const NAMED_INPUTS: ReadonlySet<string> = new Set(Object.keys(NAMED));

const ARROWS: Readonly<Record<string, string>> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
};

const NUMPAD_SIGNS: Readonly<Record<string, string>> = {
  Add: '+',
  Subtract: '-',
  Multiply: '*',
  Divide: '/',
  Decimal: '.',
  Enter: '↵',
};

/**
 * The label of an input: what the layout prints on a key where it is known
 * ("Z" for `KeyW` on AZERTY), else the key of a US layout, an arrow, "Num 8",
 * or the translated name of a special key or mouse button. An input none of
 * these knows shows its code.
 */
export function inputLabel(
  input: ControlInput,
  layout?: KeyboardLayout
): InputLabel {
  if (isNamedInput(input)) {
    return { key: `controls.keys.${input}` };
  }
  const arrow = ARROWS[input];
  if (arrow !== undefined) {
    return { text: arrow };
  }
  const printed = layout?.get(input);
  if (printed !== undefined && printed.trim() !== '') {
    return { text: printed.toUpperCase() };
  }
  return { text: fallbackText(input) };
}

function isNamedInput(input: ControlInput): input is NamedInput {
  return NAMED_INPUTS.has(input);
}

/** The label of a key from its code alone, as a US layout prints it. */
function fallbackText(code: ControlInput): string {
  const letterOrDigit = /^(?:Key|Digit)(.)$/.exec(code);
  if (letterOrDigit) {
    return letterOrDigit[1];
  }
  const numpad = /^Numpad(.+)$/.exec(code);
  if (numpad) {
    return `Num ${NUMPAD_SIGNS[numpad[1]] ?? numpad[1]}`;
  }
  return code;
}

/** An input's label as text, translated by `t` where it is a word. */
export function inputText(
  input: ControlInput,
  layout: KeyboardLayout | undefined,
  t: (key: TranslationKey) => string
): string {
  const label = inputLabel(input, layout);
  return 'key' in label ? t(label.key) : label.text;
}

/**
 * A seat's four steering inputs as one text, in the order of W A S D (up,
 * left, down, right): the arrows as `arrows`, which names them in words.
 */
export function steeringText(
  seat: SeatBindings,
  layout: KeyboardLayout | undefined,
  t: (key: TranslationKey) => string,
  arrows: TranslationKey
): string {
  const order = ['up', 'left', 'down', 'right'] as const;
  const arrowKeys = DEFAULT_CONTROL_BINDINGS.right;
  if (order.every((action) => seat[action] === arrowKeys[action])) {
    return t(arrows);
  }
  const inputs = order.map((action) => seat[action]);
  return inputs.map((input) => inputText(input, layout, t)).join(' ');
}
