import { DOCUMENT } from '@angular/common';
import { computed, inject, Injectable, signal } from '@angular/core';
import { detectLanguage, Language, LOCALES } from '@wolsok/utils-i18n';

/**
 * The language the game and its admin area speak, switched at runtime: the
 * player's choice, or the browser's preferred language while there is none.
 * Reading {@link language} inside a template, a `computed` or an `effect`
 * follows a switch.
 *
 * One instance in the app's root injector serves both, so the admin speaks
 * what the game speaks without importing the game (#3218). It holds no
 * texts: the game's `I18nService` translates the game's, the admin's
 * `AdminI18n` its own. It keeps the choice only in memory; the game's
 * settings own the choice, store it on the device and set it here again
 * once the game loads on a visit (through `I18nService.setLanguage`); until
 * then, as on an `/admin` opened by itself, it follows the browser.
 */
@Injectable({ providedIn: 'root' })
export class GameLanguage {
  private readonly detected = detectLanguage(
    inject(DOCUMENT).defaultView?.navigator.languages ?? []
  );
  private readonly chosen = signal<Language | null>(null);

  /** The language spoken. */
  public readonly language = computed(() => this.chosen() ?? this.detected);
  /** The locale for `Intl` number and date formatting, such as `'de-DE'`. */
  public readonly locale = computed(() => LOCALES[this.language()]);

  /** Speaks a language from now on, or follows the browser again for null. */
  public setLanguage(language: Language | null): void {
    this.chosen.set(language);
  }
}
