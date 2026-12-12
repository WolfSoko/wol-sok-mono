import type { trainingTips as en } from '../en/training-tips';
import type { Translation } from '@wolsok/feat-shared-bacteria-engine';

export const trainingTips: Translation<typeof en> = {
  missions: {
    steer:
      'Zieh auf der Arena, oder nimm {steerLeft}, {steerRight} oder den Stick.',
    feed: 'Steuere auf die leuchtenden Nährstoffe – ein Nährstoff gehört der Kolonie, die am meisten davon gefressen hat.',
    boost: '{boost}, oder das Boost-Feld auf dem Touchscreen.',
    attack: 'Steuere direkt hinein und booste beim Aufprall.',
    fight:
      'Erst fressen, angreifen, wenn du größer bist, mit dem Boost durchbrechen.',
  },
  arrows: 'die Pfeiltasten',
};
