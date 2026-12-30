/**
 * What the app's legal pages (`/privacy`, `/impressum`) show of the game,
 * imported as `@wolsok/feat-lazy-bac-game/legal` (#3416): the loading
 * screen's id, the tip link, and the ad network's and the statistics'
 * consent. Free of the game's stage and of Firebase, so the pages' chunks
 * stay small; the app's build fails when they reach either
 * (`tools/bacteria-game/check-light-legal-pages.mjs`). An entry of its own,
 * not `/start`: `main` imports `/start`, and esbuild puts every module it
 * re-exports into the chunks `main` loads.
 */
export { SPLASH_ID } from './lib/splash';
export { buyMeACoffeeUrl } from './lib/support/game-support';
export { GameAds } from './lib/support/ads/game-ads.service';
export type { AdNetworkName } from './lib/support/ads/ad-network-options';
export { StatsConsent } from './lib/stats-consent/stats-consent.service';
