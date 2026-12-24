import {
  type KeyValueStorage,
  readStored,
  tabStorage,
  writeStored,
} from '@wolsok/utils-browser-storage';

const TWA_SESSION_KEY = 'bacteria-game.twa';
const IN_APP = '1';

/**
 * The `source` the Play Store app's launch URL carries (`build.gradle.kts`):
 * the WebView fallback sends no referrer, and other apps' referrers say
 * nothing about this one.
 */
const APP_LAUNCH_SOURCE = 'twa';

/**
 * Whether the game runs inside the Play Store app with the given package:
 * launched with `?source=twa`, or opened from a link by Chrome, which
 * then sends the referrer `android-app://<package>`. A reload inside the app
 * loses both, hence the flag in the session storage; where that is blocked,
 * the referrer and the query still cover the page load they came with.
 */
export function isTwaSession(
  document: Document,
  appPackage: string,
  storage: KeyValueStorage | undefined = tabStorage()
): boolean {
  if (launchedByApp(document, appPackage)) {
    writeStored(TWA_SESSION_KEY, IN_APP, storage);
    return true;
  }
  return readStored(TWA_SESSION_KEY, storage) === IN_APP;
}

function launchedByApp(document: Document, appPackage: string): boolean {
  const source = new URLSearchParams(document.location.search).get('source');
  const referrer = document.referrer.replace(/\/$/, '');
  return (
    source === APP_LAUNCH_SOURCE || referrer === `android-app://${appPackage}`
  );
}
