import type { Language, Localized } from '@wolsok/utils-i18n';

/** The sites a legal notice covers: at least one, by host name. */
export type NoticeSites = readonly [string, ...string[]];

const LAST_SEPARATOR: Localized = {
  de: ' und ',
  en: ' and ',
};

/**
 * The sites a legal notice covers as running text: `a`, `a und b`,
 * `a, b und c`. No comma before the last one, in English neither, so the
 * notices read as they did before they shared their text
 * (`Intl.ListFormat` would add the serial comma in English).
 */
export function joinSites(sites: NoticeSites, language: Language): string {
  if (sites.length === 1) {
    return sites[0];
  }
  return `${sites.slice(0, -1).join(', ')}${LAST_SEPARATOR[language]}${sites.at(-1)}`;
}
