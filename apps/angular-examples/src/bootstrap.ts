import {
  FullscreenOverlayContainer,
  OverlayContainer,
} from '@angular/cdk/overlay';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { enableProdMode, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { enableAkitaProdMode } from '@datorama/akita';
import { reportError, startErrorReports } from '@wolsok/shared-error-reports';
import { deviceStorage } from '@wolsok/utils-browser-storage';
import { skipP5TranslationDownload } from '@wolsok/utils-p5-translations';
import { provideWsThanosOptions } from '@wolsok/thanos';
import { provideAppRouter } from './app/app-routing';
import { AppComponent } from './app/app.component';
import { provideCore } from './app/core/core.module';
import { environment } from './environments/environment';

if (environment.production) {
  enableProdMode();
  enableAkitaProdMode();
}

// Before Angular, so a failing start is reported too; the SDK loads beside
// the start, not before it.
startErrorReports(environment.sentry);

// Before any p5 code runs, which every app loads only with a lazy route: p5
// would download its translations from cdn.jsdelivr.net otherwise (#3306).
skipP5TranslationDownload(navigator.language, deviceStorage());

/** every pixel even of large elements, but only where the device has the memory for it */
function thanosParticleCount(): { maxParticleCount?: number } {
  const deviceMemoryGb = (navigator as Navigator & { deviceMemory?: number })
    .deviceMemory;
  return deviceMemoryGb != null && deviceMemoryGb >= 8
    ? { maxParticleCount: 6_000_000 }
    : {};
}

/**
 * Settles once the app has started or its start failed (reported here):
 * `main.ts` uncovers the page on it either way.
 */
export const appStartSettled: Promise<void> = bootstrapApplication(
  AppComponent,
  {
    providers: [
      provideZonelessChangeDetection(),
      provideAppRouter(),
      provideHttpClient(withFetch()),
      provideCore(),
      [
        provideWsThanosOptions({
          animationLength: 5000,
          ...thanosParticleCount(),
        }),
      ],
      // Only the element that fills the screen is painted, so dialogs and
      // tooltips have to move into it while a page is fullscreen.
      { provide: OverlayContainer, useClass: FullscreenOverlayContainer },
    ],
  }
).then(
  () => undefined,
  (err: unknown) => {
    console.error(err);
    reportError(err);
  }
);
