import { DOCUMENT, inject, InjectionToken } from '@angular/core';
import { CanActivateFn, Route, UrlMatcher } from '@angular/router';

/** Bacteria Wars' own site, which the shell no longer hosts (#3368). */
export const GAME_SITE_URL = 'https://bacteria-wars.wolsok.de';

/** The path the shell hosted the game under until #3368. */
const OLD_GAME_PATH = 'bacteriaGame';

const OLD_GAME_URL = new RegExp(`^/${OLD_GAME_PATH}(?=$|[/?#])/?(.*)$`);

/**
 * The game site's URL for an old shell URL of the game, with the rest of the
 * path, the query and the fragment kept, so invite and ghost links
 * (`#friend=…`, `#ghost=…`) shared from inside the shell still work; `null`
 * for any other shell URL.
 */
export function gameSiteUrl(shellUrl: string): string | null {
  const match = OLD_GAME_URL.exec(shellUrl);
  return match ? `${GAME_SITE_URL}/${match[1]}` : null;
}

/** Leaves the shell for another site, without a history entry for the shell. */
export const LEAVE_FOR_URL = new InjectionToken<(url: string) => void>(
  'leaveForUrl',
  {
    providedIn: 'root',
    factory: () => {
      const location = inject(DOCUMENT).location;
      return (url: string) => location.replace(url);
    },
  }
);

const matchOldGamePath: UrlMatcher = (segments) =>
  segments[0]?.path === OLD_GAME_PATH ? { consumed: segments } : null;

const leaveForGameSite: CanActivateFn = (_route, state) => {
  const target = gameSiteUrl(state.url);
  if (target) {
    inject(LEAVE_FOR_URL)(target);
  }
  return false;
};

/**
 * `/bacteriaGame` and everything below it leave for the game's own site.
 * Hidden: outside `APP_ROUTES`, so neither in the navigation nor the sitemap.
 */
export const GAME_SITE_REDIRECT_ROUTE: Route = {
  matcher: matchOldGamePath,
  canActivate: [leaveForGameSite],
  children: [],
};
