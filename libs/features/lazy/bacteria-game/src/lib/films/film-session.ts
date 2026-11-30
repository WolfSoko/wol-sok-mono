import { Injectable } from '@angular/core';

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
  /** True once the tutorial was offered before a match, however it ended. */
  public tutorialOffered = false;
}
