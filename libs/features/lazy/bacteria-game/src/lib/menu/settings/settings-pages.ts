import type { SettingsPage } from '../../flow/stage-screens';
import type { TranslationKey } from '../../i18n/game-texts';

/** A tile of the settings' overview: the page it opens. */
export interface SettingsPageTile {
  readonly id: SettingsPage;
  /** The Material icon's name. */
  readonly icon: string;
  readonly title: TranslationKey;
  /** One line on what the page holds. */
  readonly summary: TranslationKey;
}

/** The settings' pages, in the order the overview shows them. */
export const SETTINGS_PAGES: readonly SettingsPageTile[] = [
  page('display', 'palette'),
  page('sound', 'volume_up'),
  page('controls', 'keyboard'),
  page('screen', 'monitor'),
  page('matches', 'movie'),
  page('privacy', 'shield'),
  page('language', 'translate'),
  page('account', 'manage_accounts'),
];

function page(id: SettingsPage, icon: string): SettingsPageTile {
  return {
    id,
    icon,
    title: `settings.${id}.title`,
    summary: `settings.overview.${id}`,
  };
}

/** What decides whether a page is offered. */
export interface OfferedPagesContext {
  /** The game measures: Privacy holds nothing but the statistics' switch. */
  readonly statsAvailable: boolean;
  /** The player has a cloud account, which Account can delete. */
  readonly cloud: boolean;
}

/** The pages the overview offers: Privacy and Account only where they hold something. */
export function offeredPages({
  statsAvailable,
  cloud,
}: OfferedPagesContext): readonly SettingsPageTile[] {
  return SETTINGS_PAGES.filter(
    ({ id }) =>
      (id !== 'privacy' || statsAvailable) && (id !== 'account' || cloud)
  );
}
