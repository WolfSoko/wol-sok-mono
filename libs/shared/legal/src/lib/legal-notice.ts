/** The languages a legal notice is written in: German (binding) and English. */
export type LegalNoticeLanguage = 'de' | 'en';

const LAST_SEPARATOR: Record<LegalNoticeLanguage, string> = {
  de: ' und ',
  en: ' and ',
};

/**
 * The sites a legal notice covers as running text: `a`, `a und b`,
 * `a, b und c`. No comma before the last one, in English neither, so the
 * notices read as they did before they shared their text
 * (`Intl.ListFormat` would add the serial comma in English).
 */
export function joinSites(
  sites: readonly string[],
  language: LegalNoticeLanguage
): string {
  if (sites.length <= 1) {
    return sites.join('');
  }
  return `${sites.slice(0, -1).join(', ')}${LAST_SEPARATOR[language]}${sites.at(-1)}`;
}
