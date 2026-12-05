import { DOCUMENT } from '@angular/common';
import {
  computed,
  inject,
  Injectable,
  InjectionToken,
  signal,
} from '@angular/core';
import {
  detectLanguage,
  type Dictionary,
  Language,
  LOCALES,
  translate,
  TranslationParams,
} from '@wolsok/feat-shared-bacteria-engine';
import type { GameDictionaries, TranslationKey } from './texts/dictionaries';

/**
 * The texts {@link I18nService} starts with, before `provideGameTexts`
 * hands it any: none in the apps. The specs' setup provides it on the
 * platform, which no `TestBed.resetTestingModule()` clears.
 */
export const GAME_TEXTS = new InjectionToken<GameDictionaries>('GAME_TEXTS');

/**
 * The language the game speaks, switched at runtime: the player's choice,
 * or the browser's preferred language while there is none. Reading
 * {@link t} inside a template, a `computed` or an `effect` follows a switch.
 *
 * It keeps the choice only in memory and depends on nothing else, so any
 * service can inject it. The settings screen picks the language through
 * `GameSettingsService.set('language', …)`, which owns the choice, stores
 * it on the device and sets it here again on the next visit.
 */
@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly detected = detectLanguage(
    inject(DOCUMENT).defaultView?.navigator.languages ?? []
  );
  private readonly chosen = signal<Language | null>(null);
  private readonly dictionaries = signal<GameDictionaries | null>(
    inject(GAME_TEXTS, { optional: true })
  );

  /** The language the game speaks. */
  public readonly language = computed(() => this.chosen() ?? this.detected);
  /** The locale for `Intl` number and date formatting, such as `'de-DE'`. */
  public readonly locale = computed(() => LOCALES[this.language()]);

  /** Speaks a language from now on, or follows the browser again for null. */
  public setLanguage(language: Language | null): void {
    this.chosen.set(language);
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
    const english: Dictionary = dictionaries.en;
    return translate(
      dictionaries[this.language()],
      english,
      key,
      this.locale(),
      params
    );
  }
}
