import type { MissionId } from '@wolsok/feat-shared-bacteria-engine';
import type { PlayKind } from '../menu/play-modes';

/**
 * The training missions the tutorial film belongs to: it shows what they
 * ask of the player - steering the crosshair, and eating to grow.
 */
export const TUTORIAL_MISSIONS: readonly MissionId[] = ['steer', 'feed'];

/** True for a mission the tutorial film belongs to. */
export function isTutorialMission(mission: MissionId | null): boolean {
  return mission !== null && TUTORIAL_MISSIONS.includes(mission);
}

/**
 * The modes whose start may show the tutorial film first: a training
 * mission, or a match against the computer on a level of the player's
 * choice. The daily level, an endless run, a match for two and an online
 * match start without it.
 */
export const TUTORIAL_KINDS: ReadonlySet<PlayKind> = new Set([
  'training',
  'campaign',
  'free',
]);
