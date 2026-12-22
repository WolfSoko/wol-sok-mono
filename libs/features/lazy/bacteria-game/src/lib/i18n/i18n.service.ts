import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { GameLanguage } from '@wolsok/feat-bacteria-game-kit/language';
import { Language, translate, TranslationParams } from '@wolsok/utils-i18n';
import type { GameDictionaries, TranslationKey } from './texts/dictionaries';

/**
 * The texts {@link I18nService} starts with, before `provideGameTexts`
 * hands it any: none in the apps. The specs' setup provides it on the
 * platform, which no `TestBed.resetTestingModule()` clears.
 */
export const GAME_TEXTS = new InjectionToken<GameDictionaries>('GAME_TEXTS');

/**
 * The game's texts in the language the game speaks. The language itself is
 * `GameLanguage`'s (`@wolsok/feat-bacteria-game-kit`), which the admin area
 * reads too; {@link language}, {@link locale} and {@link setLanguage} are
 * its. Reading {@link t} inside a template, a `computed` or an `effect`
 * follows a switch.
 *
 * It keeps no choice of its own and injects only `GameLanguage` (which
 * needs only `DOCUMENT`) and the optional `GAME_TEXTS`, so any service can
 * inject it. The settings screen picks the language through
 * `GameSettingsService.set('language', …)`, which owns the choice, stores
 * it on the device and sets it here again once the game loads on a visit.
 */
@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly spoken = inject(GameLanguage);
  private readonly dictionaries = signal<GameDictionaries | null>(
    inject(GAME_TEXTS, { optional: true })
  );

  /** The language the game speaks. */
  public readonly language = this.spoken.language;
  /** The locale for `Intl` number and date formatting, such as `'de-DE'`. */
  public readonly locale = this.spoken.locale;

  /** Speaks a language from now on, or follows the browser again for null. */
  public setLanguage(language: Language | null): void {
    this.spoken.setLanguage(language);
  }

  /**
   * Speaks from these texts from now on. Only `provideGameTexts` calls it:
   * the texts are no import of this service, so a changed text renames
   * their own chunk and the entries that provide them, not every chunk
   * that injects this service (#3342).
   */
  public useDictionaries(dictionaries: GameDictionaries): void {
    this.dictionaries.set(dictionaries);
  }

  /**
   * The text at `key` in the active language, its placeholders filled from
   * `params` and the plural form picked by `params.count` - the English
   * text where the language lacks it.
   */
  public t(key: TranslationKey, params?: TranslationParams): string {
    const dictionaries = this.dictionaries();
    if (!dictionaries) {
      throw new Error(
        `No game texts for "${key}": provide them with provideGameTexts.`
      );
    }
    return translate(
      dictionaries[this.language()],
      dictionaries.en,
      key,
      this.locale(),
      params
    );
  }
}
