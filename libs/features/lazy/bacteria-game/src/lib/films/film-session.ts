import { Injectable } from '@angular/core';
import type { BossFilmId } from './boss-films';

/**
 * What a visit of the page remembers about the films, whichever stage
 * plays them: a stage is built anew when the player comes back from a page
 * of the site (the privacy policy), and must not open the game a second
 * time or hold the next match up again.
 */
@Injectable({ providedIn: 'root' })
export class FilmSession {
  /** True once the intro had its turn, whether it played or not. */
  public introOffered = false;
  /**
   * True once the tutorial failed before a match: the line does not carry
   * it, and no later start of this visit waits for it again.
   */
  public tutorialFailed = false;
  /**
   * The boss films that failed in this visit, as the tutorial does: no
   * later start of their levels waits for them again.
   */
  public readonly bossFilmsFailed = new Set<BossFilmId>();
  /** True once the film of a bought weapon had its turn in this visit. */
  public weaponFilmOffered = false;
}
