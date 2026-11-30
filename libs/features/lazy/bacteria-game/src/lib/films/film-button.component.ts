import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/translate.pipe';
import { type FilmId, filmTitle } from './film-catalog';
import { FilmScreen } from './film-screen';

/**
 * The button that plays a film the player asks for, named after the film:
 * on "How to play" and beside the training missions the tutorial belongs
 * to. Such a film plays whatever the system says about motion, and on the
 * stage's screen like any other (`FilmScreen`), so it is skipped the same
 * way, fails as quietly, and the focus comes back here once it is gone.
 */
@Component({
  selector: 'feat-lazy-bac-game-film-button',
  imports: [MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <button
      mat-stroked-button
      type="button"
      [attr.aria-label]="'films.watch' | t: { title: title() | t }"
      (click)="watch()"
    >
      <mat-icon>play_circle</mat-icon>
      {{ title() | t }}
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilmButtonComponent {
  private readonly screen = inject(FilmScreen);

  public readonly film = input.required<FilmId>();

  protected readonly title = computed(() => filmTitle(this.film()));

  protected watch(): void {
    void this.screen.play(this.film());
  }
}
