import { inject, InjectionToken } from '@angular/core';
import type { GameAdsOptions } from './ads/ad-network-options';

/** How players can pay for the game. */
export interface GameSupportOptions {
  /** `buymeacoffee.com/<handle>`, offered on the web; empty for none. */
  readonly buyMeACoffeeHandle: string;
  /**
   * Consumable Play products the Play Store app offers as tips, in display
   * order. Google Play allows tips to the developer only through Play
   * Billing, so the app never shows the Buy Me a Coffee link.
   */
  readonly playTipProductIds: readonly string[];
  /** The package of the Play Store app, to tell it from the browser. */
  readonly androidPackage: string;
  /** Who runs the site, for the footer's copyright line. */
  readonly siteOwner: string;
  /**
   * The ad network of the menu screens, null for no ads: the game then
   * loads no ad script and shows no consent banner.
   */
  readonly ads: GameAdsOptions | null;
}

/** The Buy Me a Coffee page of a handle. */
export function buyMeACoffeeUrl(handle: string): string {
  return `https://buymeacoffee.com/${encodeURIComponent(handle)}`;
}

export const GAME_SUPPORT = new InjectionToken<GameSupportOptions | null>(
  'GAME_SUPPORT',
  { factory: () => null }
);

/**
 * True on the game's own site, the one place that provides the support
 * options - false inside the showcase, which loads only the game's scripts.
 * Called in an injection context.
 */
export function onGameSite(): boolean {
  return inject(GAME_SUPPORT) !== null;
}
