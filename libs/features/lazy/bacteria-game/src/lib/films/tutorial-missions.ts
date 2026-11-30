import { type MissionId, MISSIONS } from '@wolsok/feat-shared-bacteria-engine';

/**
 * The training missions the tutorial film belongs to: it shows what they
 * ask of the player - steering the crosshair, and eating to grow.
 */
export const TUTORIAL_MISSIONS: readonly MissionId[] = ['steer', 'feed'];

/** True for a mission the tutorial film belongs to. */
export function isTutorialMission(mission: MissionId | null): boolean {
  return mission !== null && TUTORIAL_MISSIONS.includes(mission);
}

/** Those missions' places in the training, from 1 - as its list numbers them. */
export function tutorialMissionNumbers(): number[] {
  return TUTORIAL_MISSIONS.map(
    (id) => MISSIONS.findIndex((mission) => mission.id === id) + 1
  );
}
