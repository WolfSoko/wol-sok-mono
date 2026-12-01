// Native Federation has to set up the import map before any shared dependency
// is evaluated, so the application is pulled in behind an async boundary.
// The loading screen (#app-splash in index.html) covers the page from the
// first paint; its wave needs the shared loading-wave core, so it starts
// after federation too, beside the app's own bundles (splash/loading-screen.ts).
import { initFederation } from '@angular-architects/native-federation';
import { environment } from './environments/environment';
import { runLoadingScreen } from './splash/loading-screen';

const manifest = `/assets/federation.manifest${
  environment.production ? '.prod' : ''
}.json`;

initFederation(manifest)
  .catch((err) => console.error('Failed to initialise native federation:', err))
  .then(() =>
    runLoadingScreen(document, {
      loadSplash: () => import('./splash/splash'),
      startApp: () =>
        import('./bootstrap').then(({ appStartSettled }) => appStartSettled),
      nextFrame: () =>
        new Promise((resolve) => requestAnimationFrame(() => resolve())),
    })
  )
  .catch((err) => console.error('Failed to bootstrap the application:', err));
