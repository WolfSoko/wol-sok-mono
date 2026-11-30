import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/translate.pipe';
import { filmAbout, FILM_IDS, type FilmId, filmTitle } from './film-catalog';
import { FilmScreen } from './film-screen';
import { VictoryFilm } from './victory-film';

/**
 * The films to watch again, for "How to play": the intro and the tutorial
 * always, the victory film once its level is won (`VictoryFilm.unlocked`).
 * A film the player asks for here plays whatever the system says about
 * motion, and on the stage's screen like any other (`FilmScreen`), so it
 * can be skipped the same way and fails as quietly.
 */
@Component({
  selector: 'feat-lazy-bac-game-film-list',
  imports: [MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <ul class="films">
      @for (film of films(); track film.id) {
        <li>
          <button
            mat-stroked-button
            type="button"
            [attr.aria-label]="'films.watch' | t: { title: film.title | t }"
            (click)="watch(film.id)"
          >
            <mat-icon>play_circle</mat-icon>
            {{ film.title | t }}
          </button>
          <span class="about">{{ film.about | t }}</span>
        </li>
      }
    </ul>
  `,
  styles: `
    .films {
      display: grid;
      gap: 0.9rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: grid;
      justify-items: start;
      gap: 0.3rem;
    }

    .about {
      font-size: 0.9rem;
      line-height: 1.4;
      color: var(--bw-soft);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilmListComponent {
  private readonly screen = inject(FilmScreen);
  private readonly victoryFilm = inject(VictoryFilm);

  /** The films on offer, in the catalog's order. */
  protected readonly films = computed(() =>
    FILM_IDS.filter(
      (id) => id !== 'victory' || this.victoryFilm.unlocked()
    ).map((id) => ({ id, title: filmTitle(id), about: filmAbout(id) }))
  );

  protected watch(id: FilmId): void {
    void this.screen.play(id);
  }
}
