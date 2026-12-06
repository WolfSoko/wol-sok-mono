import {
  FullscreenOverlayContainer,
  OverlayContainer,
} from '@angular/cdk/overlay';
import {
  ApplicationConfig,
  provideZonelessChangeDetection,
} from '@angular/core';
import { provideAnimations } from '@angular/platform-browser/animations';
import {
  provideRouter,
  withEnabledBlockingInitialNavigation,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import {
  provideGameSupport,
  provideGameTexts,
} from '@wolsok/feat-lazy-bac-game/start';
import { GAME_DICTIONARIES } from '@wolsok/feat-lazy-bac-game/texts';
import { provideErrorReports } from '@wolsok/shared-error-reports';
import { environment } from '../environments/environment';
import { errorReports } from '../release';
import { provideGameAnalytics } from './analytics/analytics';
import { appRoutes } from './app.routes';
import { providePwaUpdates } from './pwa-updates';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    // Angular's errors to Sentry, on the live site only (main.ts starts
    // it).
    provideErrorReports(errorReports(environment.sentry)),
    provideAnimations(),
    // The game's texts, for the game and the pages beside it (the watch
    // page, the update offer).
    provideGameTexts(GAME_DICTIONARIES),
    // Blocking: providePwaUpdates holds this first navigation, which loads
    // the game, until its start check settled (LOCATION_INITIALIZED, #3340).
    provideRouter(appRoutes, withEnabledBlockingInitialNavigation()),
    provideServiceWorker('ngsw-worker.js', {
      enabled: environment.production,
      registrationStrategy: 'registerWhenStable:30000',
    }),
    providePwaUpdates(),
    // Only the element that fills the screen is painted, so dialogs and
    // tooltips have to move into it while a page is fullscreen.
    { provide: OverlayContainer, useClass: FullscreenOverlayContainer },
    provideGameSupport(environment.support),
    // The usage statistics, on the live site and with the player's consent
    // only.
    provideGameAnalytics(environment.gameCloud),
  ],
};
