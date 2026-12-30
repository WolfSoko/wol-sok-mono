export * from './lib/routes';
export {
  ADMIN_PATH,
  GAME_SITE_URL,
  LEGAL_NOTICE_PATH,
  PRIVACY_POLICY_PATH,
  PRIVACY_POLICY_URL,
} from '@wolsok/feat-shared-bacteria-engine/site';
export { SPLASH_ID } from './lib/splash';
export { PlayInProgress } from './lib/play-in-progress';
export {
  GALLERY_PATH,
  WATCH_PARAM,
  WATCH_PATH,
} from '@wolsok/feat-shared-bacteria-engine/site';
export { gameFirebaseApp } from '@wolsok/feat-bacteria-cloud';
export { provideGameCloud } from '@wolsok/feat-bacteria-cloud/provide';
export type { GameCloudOptions } from '@wolsok/feat-bacteria-cloud';
export { StatsConsent } from './lib/stats-consent/stats-consent.service';
export { provideGameSupport } from './lib/support/provide-game-support';
export { GameAds } from './lib/support/ads/game-ads.service';
export type { GameSupportOptions } from './lib/support/game-support';
export { buyMeACoffeeUrl } from './lib/support/game-support';
export type { AdNetworkName } from './lib/support/ads/ad-network-options';
export { I18nService } from './lib/i18n/i18n.service';
export { provideGameTexts } from './lib/i18n/provide-game-texts';
export { FILM_IDS, filmSources } from './lib/films/film-catalog';
