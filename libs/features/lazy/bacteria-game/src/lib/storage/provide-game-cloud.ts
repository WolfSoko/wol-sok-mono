import {
  EnvironmentProviders,
  inject,
  provideEnvironmentInitializer,
} from '@angular/core';
import {
  injectFirebaseConnection,
  provideFirebase,
} from './firebase-connection';
import { CloudConnection } from './cloud-connection';
import type { GameCloudOptions } from './game-cloud';

/**
 * Connects the game to its Firebase project: the player's progress then
 * follows their account, a guest one at first, one they can sign in to
 * with Google later. Without options - no project set up yet - everything
 * stays in the browser's local storage.
 *
 * Belongs into the providers of the route the game is loaded under, so the
 * app's other pages (privacy, legal notice, `/watch`) load no game cloud.
 */
export function provideGameCloud(
  options: GameCloudOptions | null
): EnvironmentProviders[] {
  if (options === null) {
    return [
      provideEnvironmentInitializer(() => inject(CloudConnection).use(null)),
    ];
  }
  return [
    ...provideFirebase(options),
    provideEnvironmentInitializer(() =>
      inject(CloudConnection).use(injectFirebaseConnection())
    ),
  ];
}
