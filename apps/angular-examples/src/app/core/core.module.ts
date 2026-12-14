import {
  EnvironmentProviders,
  importProvidersFrom,
  Provider,
} from '@angular/core';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { provideAnimations } from '@angular/platform-browser/animations';
import { provideServiceWorker } from '@angular/service-worker';
import { AkitaNgRouterStoreModule } from '@datorama/akita-ng-router-store';
import { AkitaNgDevtools } from '@datorama/akita-ngdevtools';
import { AuthModule, provideFirebaseAccount } from '@wolsok/feat-api-auth';
import { provideDataAccess } from '@wolsok/shared-data-access';
import { Angulartics2Module } from 'angulartics2';
import { environment } from '../../environments/environment';
import { provideShellErrorHandler } from './stale-bundle-error-handler';

export const provideCore: () => Array<Provider | EnvironmentProviders> = () => [
  provideAnimations(),
  provideServiceWorker('ngsw-worker.js', {
    enabled: environment.production,
  }),
  provideDataAccess(environment.firebaseConfig),
  importProvidersFrom(
    AkitaNgDevtools.forRoot(),
    AkitaNgRouterStoreModule,
    MatSnackBarModule,
    Angulartics2Module.forRoot(),
    AuthModule.forRoot()
  ),
  // The signed-in account for features that save per user (shader examples).
  provideFirebaseAccount(),
  // Angular's errors to Sentry (production build only), and a reload for a
  // `@defer` chunk a release removed.
  provideShellErrorHandler(),
];
