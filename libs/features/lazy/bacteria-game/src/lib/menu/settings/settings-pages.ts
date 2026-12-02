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
];

function page(id: SettingsPage, icon: string): SettingsPageTile {
  return {
    id,
    icon,
    title: `settings.${id}.title`,
    summary: `settings.overview.${id}`,
  };
}

/**
 * The pages the overview offers: Privacy only where the game measures,
 * since it holds nothing but the statistics' switch.
 */
export function offeredPages(
  statsAvailable: boolean
): readonly SettingsPageTile[] {
  return SETTINGS_PAGES.filter(({ id }) => id !== 'privacy' || statsAvailable);
}
