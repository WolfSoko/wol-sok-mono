import {
  afterNextRender,
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
} from '@angular/core';
import { GameAds } from './ads/game-ads.service';
import { GAME_SUPPORT, GameSupportOptions } from './game-support';
import { InstallOffer } from './install-offer.service';

/**
 * Turns on the tips, the ads and the install offer, in the app config:
 * without it the game offers none of them.
 */
export function provideGameSupport(
  options: GameSupportOptions
): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: GAME_SUPPORT, useValue: options },
    // The consent banner comes with the ad script, and has to be up before
    // the first ad is asked for - so the script loads with the app, once
    // its first view is up.
    provideEnvironmentInitializer(() => {
      const ads = inject(GameAds);
      afterNextRender(() => ads.start());
      // The browser offers its install prompt once, early: someone has to be
      // listening before the menu is up.
      inject(InstallOffer);
    }),
  ]);
}
