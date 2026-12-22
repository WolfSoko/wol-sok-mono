/**
 * What the admin area (`@wolsok/feat-lazy-bac-wars-admin`, ADR 0012) takes
 * from the game, imported as `@wolsok/feat-lazy-bac-game/admin-kit`: the
 * splash id, the language and the avatar. Never the game's routes or its component, so the
 * admin chunk does not pull the game in. The project and the cloud's
 * commands are `@wolsok/feat-bacteria-cloud`'s, the contracts of the boards
 * and the admin commands the engine's (`/cloud`); the admin takes them there.
 */

// The page's loading splash, which only the game itself takes down.
export { SPLASH_ID } from './lib/splash';

// The language the game speaks. The helpers for a dictionary of its own
// are `@wolsok/utils-i18n`'s.
export { I18nService } from './lib/i18n/i18n.service';
export type { TranslationKey } from './lib/i18n/game-texts';

// Players.
export { AvatarComponent } from '@wolsok/feat-bacteria-game-kit';
