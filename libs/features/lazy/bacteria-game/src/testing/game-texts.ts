import type { StaticProvider } from '@angular/core';
import { GAME_TEXTS } from '../lib/i18n/i18n.service';
import { DICTIONARIES } from '../lib/i18n/texts/dictionaries';

/**
 * The game's texts for a spec setup's platform providers
 * (`setupZonelessTestEnv({ extraProviders: [gameTextsForSpecs] })`): the
 * apps hand them over with `provideGameTexts`, which no spec has to repeat.
 */
export const gameTextsForSpecs: StaticProvider = {
  provide: GAME_TEXTS,
  useValue: DICTIONARIES,
};
