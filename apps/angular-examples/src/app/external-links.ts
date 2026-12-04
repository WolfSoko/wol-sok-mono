import { GAME_SITE_URL } from './core/game-site-redirect';

/** An entry of the navigation that leads to another site, not a route. */
export interface ExternalNavLink {
  linkText: string;
  subTitle?: string;
  href: string;
}

/**
 * Projects of their own, listed after the routes in the side navigation and
 * on the home page. Bacteria Wars left the shell for its own site in #3368.
 */
export const EXTERNAL_LINKS: readonly ExternalNavLink[] = [
  { linkText: 'Bacteria Wars', subTitle: 'Its own site', href: GAME_SITE_URL },
];
