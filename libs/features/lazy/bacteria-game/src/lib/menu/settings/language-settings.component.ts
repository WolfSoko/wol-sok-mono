import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { Language, LANGUAGES } from '@wolsok/feat-shared-bacteria-engine';
import { TranslatePipe } from '../../i18n/translate.pipe';
import { GameSettingsService } from '../../settings.service';

/** Settings -> Language: a language of the game, or the browser's. */
@Component({
  selector: 'feat-lazy-bac-game-language-settings',
  imports: [MatButtonToggleModule, TranslatePipe],
  template: `
    <mat-button-toggle-group
      class="language-picker"
      hideSingleSelectionIndicator
      [attr.aria-label]="'settings.language.title' | t"
      [value]="languageChoice()"
      (change)="pickLanguage($event.value)"
    >
      <mat-button-toggle [value]="automatic">
        {{ 'settings.language.automatic' | t }}
      </mat-button-toggle>
      @for (language of languages; track language.id) {
        <!-- Each language under its own name, read out in that language. -->
        <mat-button-toggle [value]="language.id" [attr.lang]="language.id">
          {{ language.name }}
        </mat-button-toggle>
      }
    </mat-button-toggle-group>
    <p class="section-note">{{ 'settings.language.note' | t }}</p>
  `,
  styleUrls: ['./settings-page.scss'],
  styles: `
    /* As wide as its options, not the whole page. */
    .language-picker {
      align-self: flex-start;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LanguageSettingsComponent {
  private readonly settings = inject(GameSettingsService);

  /** The picker's value for following the browser. */
  protected readonly automatic = 'auto' as const;
  protected readonly languages = LANGUAGES;
  protected readonly languageChoice = computed(
    () => this.settings.value('language') ?? this.automatic
  );

  protected pickLanguage(value: Language | 'auto'): void {
    this.settings.set('language', value === this.automatic ? null : value);
  }
}
