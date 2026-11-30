import type { films as en } from '../en/films';
import type { Translation } from '@wolsok/feat-shared-bacteria-engine';

export const films: Translation<typeof en> = {
  title: 'Filme',
  skip: 'Überspringen',
  watch: 'Ansehen: {title}',
  forMissions: 'Der Film zu Mission {first} und {second}.',
  intro: {
    title: 'Die Petrischale',
    about: 'Die Kamera steigt über die Schale, in der die Kolonien kämpfen.',
  },
  tutorial: {
    title: 'Bewegen und fressen',
    about:
      'Steuere das Fadenkreuz über das Futter: Deine Kolonie folgt ihm, frisst und wächst.',
  },
  victory: {
    title: 'Kampf in der Blutbahn',
    about:
      'Stäbchenbakterien bringen in einem Blutgefäß einen riesigen Kokkus zum Platzen.',
  },
  phage: {
    title: 'Phagen-Schlag',
    about:
      'Phagen regnen auf eine Kolonie, und die getroffenen Zellen platzen.',
  },
};
