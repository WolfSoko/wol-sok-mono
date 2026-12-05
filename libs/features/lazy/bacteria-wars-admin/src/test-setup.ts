import { setupZonelessTestEnv } from 'jest-preset-angular/setup-env/zoneless';
import { gameTextsForSpecs } from '@wolsok/feat-lazy-bac-game/testing';

setupZonelessTestEnv({
  // The game's components the admin shows (avatars) speak its texts.
  extraProviders: [gameTextsForSpecs],
  errorOnUnknownElements: true,
  errorOnUnknownProperties: true,
});
