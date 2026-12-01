// Native Federation has to set up the import map before any shared dependency
// is evaluated, so the application is pulled in behind an async boundary.
// The loading screen (#app-splash in index.html) shows from the first paint;
// its wave needs the shared loading-wave core, so it starts after federation
// too, beside the app's own bundles, and ends once the app has rendered.
import { initFederation } from '@angular-architects/native-federation';
import { environment } from './environments/environment';

const manifest = `/assets/federation.manifest${
  environment.production ? '.prod' : ''
}.json`;

initFederation(manifest)
  .catch((err) => console.error('Failed to initialise native federation:', err))
  .then(() => {
    const splash = import('./splash/splash')
      .then(({ showSplash }) => showSplash(document))
      .catch((err) => {
        // the app starts all the same; the screen just shows no wave
        console.error('Failed to show the loading wave:', err);
        return undefined;
      });
    return import('./bootstrap')
      .then(({ appStarted }) => appStarted)
      .then(async (started) => {
        // a failed start keeps the loading screen, as the spinner did
        if (started) {
          await (await splash)?.end();
        }
      });
  })
  .catch((err) => console.error('Failed to bootstrap the application:', err));
