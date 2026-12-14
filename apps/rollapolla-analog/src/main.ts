import { mergeApplicationConfig } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideAnimations } from '@angular/platform-browser/animations';

import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { provideGoogleAnalytics } from './app/core/analytics/google-analytics';
import { provideFormerConsentCleanup } from './app/core/consent/forget-former-consent';
import { environment } from './environments/environment';

bootstrapApplication(
  AppComponent,
  mergeApplicationConfig(appConfig, {
    providers: [
      provideAnimations(),
      provideFormerConsentCleanup(),
      // browser only, so the analytics SDK never reaches the server bundle;
      // not from `nx serve` and the e2e tests (environment.develop). It loads
      // only with the visitor's consent.
      ...(environment.prod ? [provideGoogleAnalytics()] : []),
    ],
  })
).catch((err) => console.error(err));
