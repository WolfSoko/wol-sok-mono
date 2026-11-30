import type { help as en } from '../en/help';
import type { Translation } from '@wolsok/feat-shared-bacteria-engine';

export const help: Translation<typeof en> = {
  title: 'Spielanleitung',
  steps: {
    steer: {
      title: 'Steuere das Fadenkreuz',
      text: 'Deine Kolonie folgt ihrem Fadenkreuz. Gut genährte Bakterien teilen sich, und die Marmeladentropfen geben dem einen Schub, der sie zuerst erwischt.',
    },
    boost: {
      title: 'Zünde den Boost',
      text: 'Ein paar Sekunden lang sind deine Bakterien schneller und angriffslustiger, dann lädt der Boost wieder auf – zünde ihn, um eine Front zu durchbrechen.',
    },
    eat: {
      title: 'Friss die andere Kolonie',
      text: 'Umzingle den Gegner, um ihn zu fressen. Das Match endet, wenn eine Kolonie verschwunden ist, wenn die Uhr eines Levels auf Zeit abläuft oder wenn eine Kolonie auf einem Ernte-Level genug Pellets gefressen hat – gewinne schnell und sauber für eine bessere Medaille.',
      neutral:
        'Graue Kolonien sind neutral: Niemand steuert sie und sie zählen für keine Seite. Friss sie zuerst und deine Armee wächst.',
    },
  },
  ground: {
    separator: '–',
    title: 'Untergrund',
    twice: 'doppelt',
    times: '{count}-mal',
    rules: {
      agar: 'Bakterien teilen sich {times} so schnell.',
      antibiotic:
        'zehrt an der Energie – bleib zu lange, und deine Bakterien sterben.',
      ice: 'Bakterien kriechen mit {percent} % ihres Tempos.',
      heat: 'Bakterien gehen härter auf den Gegner los.',
      hill: 'wer lange genug die meisten Bakterien darauf hat, gewinnt.',
    },
  },
  keyboard: {
    title: 'Tastatur',
    steers: '{name} steuert mit',
    boosts: ', boostet mit',
    fires: 'und feuert mit',
    arrows: 'Pfeiltasten',
    both: 'Gegen den Computer kannst du beide nutzen.',
    weapon: 'Eine Waffe trägt nur, wer gegen den Computer spielt.',
    change: 'Ändern kannst du sie unter Einstellungen → Steuerung.',
    or: 'oder',
    pauses: 'pausiert,',
    fullscreen: 'schaltet das Vollbild um.',
  },
  touch: {
    title: 'Touch',
    controls:
      'Berühr deine Seite der Arena und schieb den Joystick: Er sitzt, wo dein Finger landet, und folgt ihm. Die Boost-Taste wartet in deiner Ecke. Allein kannst du auch dein Fadenkreuz auf der anderen Seite der Arena ziehen.',
    twoPlayers:
      'Zu zweit legt ihr das Handy flach zwischen euch, jeder an ein Ende – die Steuerung ist jeweils zu euch gedreht.',
  },
  privacy: {
    title: 'Datenschutz',
    before:
      'Was das Spiel über dich speichert und wie du es löschen lassen kannst, steht in der',
    link: 'Datenschutzerklärung',
    after: '.',
  },
};
