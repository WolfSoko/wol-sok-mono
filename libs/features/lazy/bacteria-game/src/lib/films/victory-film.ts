import { computed, inject, Injectable } from '@angular/core';
import { reducedMotionNow } from '@wolsok/feat-bacteria-rendering';
import type {
  MedalAward,
  MedalTier,
} from '@wolsok/feat-shared-bacteria-engine';
import { ProgressService } from '../progress.service';
import { GameStateStore } from '../state/game.states';
import { FilmScreen } from './film-screen';

/** The level whose first win the victory film rewards: "22 · Bloodstream". */
export const VICTORY_LEVEL_ID = 'bloodstream';

/**
 * How long the end of a won match rings, in ms: the jingle and the bells
 * of its medallion (`GameSound.matchEnd`). The film brings its own sound
 * and waits for them - with the default vaporize effect they are over as
 * the dust settles anyway.
 */
export const VICTORY_FANFARE_MS = 2_600;

/** The medallions a level holds, by difficulty. */
type LevelMedals = Readonly<Partial<Record<string, MedalTier>>>;

/**
 * True when the match that earned `award` was the level's first win at any
 * difficulty: it won a medallion (every win does), the level held none at
 * its difficulty before, and `held` - the level's medallions after the
 * match - names no other difficulty.
 */
export function isFirstWin(
  award: MedalAward | null,
  held: LevelMedals | undefined
): boolean {
  if (award === null || award.medal === null || award.previousBest !== null) {
    return false;
  }
  return Object.keys(held ?? {}).every(
    (difficulty) => difficulty === award.record.difficulty
  );
}

/**
 * The film after the player's first win on {@link VICTORY_LEVEL_ID}
 * against the computer, in the campaign or in free play, between the
 * arena turning to dust and the result.
 *
 * "First" is read from the player's progress, not remembered on the
 * device: the medallions follow the account, so the film plays once per
 * player however many devices they play on, and a win before the film
 * existed counts as well. Until the stored progress is known, nothing
 * tells a first win from a later one, and the film is left out. A couch,
 * online, ghost, daily or endless match on the level plays none, nor does
 * a system that asks for less motion: no film starts by itself there, and
 * this one is on "How to play" once the level is won ({@link unlocked}).
 * Provided by the stage component, one per stage.
 */
@Injectable()
export class VictoryFilm {
  private readonly films = inject(FilmScreen);
  private readonly store = inject(GameStateStore);
  private readonly progress = inject(ProgressService);

  /** True once the level is won: the film can be watched from "How to play". */
  public readonly unlocked = computed(
    () => Object.keys(this.levelMedals() ?? {}).length > 0
  );

  /**
   * What follows the dust of the match that just ended: the film, where
   * that match earned it, once the end's fanfare has rung out - null for
   * any other match. Called as the match ends.
   */
  public epilogue(): (() => Promise<unknown>) | null {
    if (!this.earned()) {
      return null;
    }
    const fanfareOver = new Promise<void>((resolve) =>
      setTimeout(resolve, VICTORY_FANFARE_MS)
    );
    return () => fanfareOver.then(() => this.films.play('victory'));
  }

  private earned(): boolean {
    const { kind, levelId } = this.store.matchRules();
    return (
      this.films.canShow() &&
      kind === 'vs-computer' &&
      levelId === VICTORY_LEVEL_ID &&
      this.progress.loaded() &&
      isFirstWin(
        this.store.snapshot().earnings?.award ?? null,
        this.levelMedals()
      ) &&
      !reducedMotionNow()
    );
  }

  private levelMedals(): LevelMedals | undefined {
    return this.progress.medals()[VICTORY_LEVEL_ID];
  }
}
