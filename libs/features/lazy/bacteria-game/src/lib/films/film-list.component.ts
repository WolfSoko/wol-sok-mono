import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { TranslatePipe } from '../i18n/translate.pipe';
import { BossFilm } from './boss-film';
import { FilmButtonComponent } from './film-button.component';
import { filmAbout, FILM_IDS, type FilmId } from './film-catalog';
import { VictoryFilm } from './victory-film';
import { WeaponFilm } from './weapon-film';

/**
 * The films to watch again, for "How to play": the intro and the tutorial
 * always, the others once the player has what each rewards - the victory
 * film its level won (`VictoryFilm.unlocked`), the weapon's film the
 * weapon owned (`WeaponFilm.unlocked`), a boss film its level reached on
 * the campaign's ladder or the film shown on the device already
 * (`BossFilm.unlocked`).
 */
@Component({
  selector: 'feat-lazy-bac-game-film-list',
  imports: [FilmButtonComponent, TranslatePipe],
  template: `
    <ul class="films">
      @for (film of films(); track film.id) {
        <li>
          <feat-lazy-bac-game-film-button [film]="film.id" />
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
  private readonly victoryFilm = inject(VictoryFilm);
  private readonly weaponFilm = inject(WeaponFilm);
  private readonly bossFilm = inject(BossFilm);

  /** Whether each film is on offer: its reward earned, or none needed. */
  private readonly unlocked: Readonly<Record<FilmId, () => boolean>> = {
    intro: () => true,
    tutorial: () => true,
    victory: this.victoryFilm.unlocked,
    phage: this.weaponFilm.unlocked,
    meltdown: () => this.bossFilm.unlocked('meltdown'),
    patientZero: () => this.bossFilm.unlocked('patientZero'),
    leviathan: () => this.bossFilm.unlocked('leviathan'),
  };

  /** The films on offer, in the catalog's order. */
  protected readonly films = computed(() =>
    FILM_IDS.filter((id) => this.unlocked[id]()).map((id) => ({
      id,
      about: filmAbout(id),
    }))
  );
}
