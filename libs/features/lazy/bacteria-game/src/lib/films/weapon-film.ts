import { computed, inject, Injectable } from '@angular/core';
import { reducedMotionNow } from '@wolsok/feat-bacteria-rendering';
import type { WeaponId } from '@wolsok/feat-shared-bacteria-engine';
import { EvolutionService } from '../evolution.service';
import { FilmScreen } from './film-screen';
import { FilmSession } from './film-session';

/** The weapon that has a film: the phage strike. */
export const FILM_WEAPON: WeaponId = 'phage-strike';

/**
 * How long a purchase's own moment plays on before the film, in ms, from
 * the moment its strands of DNA land: the burst of light, the screen's
 * flash and shake and the chime (`evolution-fx.ts`, `GameSound.evolve`).
 * The film covers the screen and brings its own sound.
 */
export const PURCHASE_MOMENT_MS = 900;

/**
 * The film of the phage strike, played as the player buys the weapon on
 * the Evolution screen - once the purchase went through and its own
 * moment has played, never instead of either.
 *
 * It plays for every purchase of the weapon, a re-buy after a reset of the
 * evolution included, but once per visit of the page at most
 * (`FilmSession`): whether the weapon was bought before a reset is kept
 * nowhere, and nothing is stored on the device for it. With less motion
 * asked for it does not play: the tap asked for the weapon, not for a
 * film, and no film starts by itself there. Whoever owns the weapon finds
 * the film on "How to play" ({@link unlocked}). Provided by the stage
 * component, one per stage.
 */
@Injectable()
export class WeaponFilm {
  private readonly films = inject(FilmScreen);
  private readonly session = inject(FilmSession);
  private readonly evolution = inject(EvolutionService);

  /** True while the weapon is owned: the film can be watched from "How to play". */
  public readonly unlocked = computed(() => this.evolution.owns(FILM_WEAPON));

  /**
   * A weapon was bought and its strands have landed: plays its film, where
   * it has one that is due, once the purchase's moment is over. `onScreen`
   * tells whether the screen of the purchase is still open by then: the
   * film belongs to it and follows the player nowhere else.
   */
  public async bought(
    weapon: WeaponId,
    onScreen: () => boolean
  ): Promise<void> {
    if (!this.due(weapon)) {
      return;
    }
    this.session.weaponFilmOffered = true;
    await new Promise((resolve) => setTimeout(resolve, PURCHASE_MOMENT_MS));
    if (onScreen()) {
      await this.films.play('phage');
    }
  }

  private due(weapon: WeaponId): boolean {
    return (
      weapon === FILM_WEAPON &&
      !this.session.weaponFilmOffered &&
      this.films.canShow() &&
      !reducedMotionNow()
    );
  }
}
