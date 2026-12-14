import { mergeApplicationConfig } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideAnimations } from '@angular/platform-browser/animations';

import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { provideGoogleAnalytics } from './app/core/analytics/google-analytics';
import { provideEzoicAds } from './app/core/ads/ezoic-ads';
import { provideFormerConsentCleanup } from './app/core/consent/forget-former-consent';
import { environment } from './environments/environment';

bootstrapApplication(
  AppComponent,
  mergeApplicationConfig(appConfig, {
    providers: [
      provideAnimations(),
      provideFormerConsentCleanup(),
      // browser only, so neither the analytics SDK nor the calls to Ezoic
      // reach the server bundle; not from `nx serve` and the e2e tests
      // (environment.develop). The analytics load only with the visitor's
      // consent in Gatekeeper.
      ...(environment.prod
        ? [provideGoogleAnalytics(), provideEzoicAds()]
        : []),
    ],
  })
).catch((err) => console.error(err));
