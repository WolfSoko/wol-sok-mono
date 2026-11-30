import type { controls as en } from '../en/controls';
import type { Translation } from '@wolsok/feat-shared-bacteria-engine';

export const controls: Translation<typeof en> = {
  joystick: 'Joystick {name}',
  boost: {
    ready: 'Boost',
    boosting: 'Boost läuft',
    cooldown: '{seconds} s',
    button: 'Boost für {name}',
    recharge: 'Boost lädt auf',
  },
  weaponKeys: {
    before: 'Im Match gegen den Computer feuert',
    e: 'E',
    or: 'oder die',
    shift: 'rechte Umschalttaste',
    after: 'deine Waffe ab.',
  },
  keys: {
    Space: 'Leertaste',
    Enter: 'Eingabe',
    ShiftLeft: 'Umschalt links',
    ShiftRight: 'Umschalt rechts',
    ControlLeft: 'Strg links',
    ControlRight: 'Strg rechts',
    AltLeft: 'Alt',
    AltRight: 'Alt Gr',
    MetaLeft: 'Meta links',
    MetaRight: 'Meta rechts',
    Backspace: 'Rücktaste',
    CapsLock: 'Feststelltaste',
    Mouse1: 'Mittlere Maustaste',
    Mouse2: 'Rechte Maustaste',
    Mouse3: 'Maustaste Zurück',
    Mouse4: 'Maustaste Vor',
  },
  colors: {
    left: 'Linker Spieler',
    right: 'Rechter Spieler',
    group: 'Farbe: {seat}',
    locked: '{color}, gesperrt: {lock}',
    lockedTip: '{color} – {lock}',
    toEarn: 'Farben zum Freischalten',
  },
};
