/**
 * The game site's paths and URLs (`lib/site/`): the legal pages, the admin
 * area, the replay viewer and the gallery, and the id of its loading
 * splash. Imported as `@wolsok/feat-shared-bacteria-engine/site` by what
 * loads at start (the app's routes, the game's footer and splash, the legal
 * pages) and by the admin area and the functions' pages: the main entry
 * would put the whole engine into the start's chunks, so an engine change
 * renamed them all (#3427). A name enters it with its first consumer
 * outside the engine.
 */
export {
  ADMIN_PATH,
  GAME_SITE_URL,
  LEGAL_NOTICE_PATH,
  PRIVACY_POLICY_PATH,
  PRIVACY_POLICY_URL,
} from './lib/site/legal-links';
export {
  GALLERY_PATH,
  galleryPath,
  galleryUrl,
  inLang,
  WATCH_PARAM,
  WATCH_PATH,
} from './lib/site/watch-links';
export { SPLASH_ID } from './lib/site/splash';
