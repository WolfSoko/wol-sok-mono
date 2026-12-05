import {
  EnvironmentProviders,
  inject,
  provideEnvironmentInitializer,
} from '@angular/core';
import { I18nService } from './i18n.service';
import type { GameDictionaries } from './texts/dictionaries';

/**
 * Hands the game's texts to {@link I18nService}: the remote's app config
 * for its own pages, and the entry route for the game inside the shell.
 * The texts come from `@wolsok/feat-lazy-bac-game/texts`, imported only by
 * those two, so a changed text renames only their chunks (#3342).
 */
export function provideGameTexts(
  dictionaries: GameDictionaries
): EnvironmentProviders {
  return provideEnvironmentInitializer(() =>
    inject(I18nService).useDictionaries(dictionaries)
  );
}
