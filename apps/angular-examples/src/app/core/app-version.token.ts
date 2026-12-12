import { InjectionToken } from '@angular/core';
import { version } from '../../environments/version';

/**
 * The shell's version tag, shown in the footer. Kept out of the
 * environment, which many modules import: the tag changes with every
 * release, and every chunk holding it gets a new name the service worker
 * downloads again (#3380). Only the footer injects it.
 */
export const APP_VERSION: InjectionToken<string | undefined> =
  new InjectionToken<string | undefined>('app version', {
    providedIn: 'root',
    factory: () => version,
  });
