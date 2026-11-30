/**
 * The touch controls of a match - the joystick zone and the boost pad - and
 * the colour picker of the two seats.
 */
export const controls = {
  joystick: 'Joystick {name}',
  boost: {
    ready: 'Boost',
    boosting: 'Boosting',
    cooldown: '{seconds}s',
    button: 'Boost {name}',
    recharge: 'Boost recharge',
  },
  /** The names of keys and mouse buttons a binding shows. */
  keys: {
    Space: 'Space',
    Enter: 'Enter',
    ShiftLeft: 'Left Shift',
    ShiftRight: 'Right Shift',
    ControlLeft: 'Left Ctrl',
    ControlRight: 'Right Ctrl',
    AltLeft: 'Alt',
    AltRight: 'Alt Gr',
    MetaLeft: 'Left Meta',
    MetaRight: 'Right Meta',
    Backspace: 'Backspace',
    CapsLock: 'Caps Lock',
    Mouse1: 'Middle mouse button',
    Mouse2: 'Right mouse button',
    Mouse3: 'Back mouse button',
    Mouse4: 'Forward mouse button',
  },
  colors: {
    left: 'Left player',
    right: 'Right player',
    group: 'Colour of {seat}',
    locked: '{color}, locked: {lock}',
    lockedTip: '{color} - {lock}',
    toEarn: 'Colours still to earn',
  },
};
