import {
  deviceStorage,
  type KeyValueStorage,
  readStoredJson,
  writeStored,
} from '@wolsok/utils-browser-storage';

/**
 * The p5 version whose translation cache key is filled. Kept equal to
 * the installed p5's version by `p5-version.spec.ts` in
 * `feat-lazy-fourier-analysis`.
 */
export const P5_VERSION = '2.4.0';

/** A translation without entries: p5 then prints the English it bundles. */
const NO_TRANSLATION = '{}';

/**
 * Keeps p5 from downloading the translations of its friendly error
 * messages: p5 fetches them (from the page's origin, then from
 * cdn.jsdelivr.net) when its cache holds none for `language`. Stores an
 * empty one where nothing readable is stored, so p5 reads that instead. Must run
 * before p5 is evaluated; a missing or refusing storage is left as it is.
 *
 * @param language the language p5 reads: `navigator.language`
 * @param storage where p5 caches it: the browser's `localStorage`
 */
export function skipP5TranslationDownload(
  language: string = navigator.language,
  storage: KeyValueStorage | undefined = deviceStorage()
): void {
  const key = `${language}-${P5_VERSION}`;
  // p5 takes a stored entry as is and parses it: one that is not JSON (cut
  // short, empty) would fail there, so only a parsed value is kept.
  if (readStoredJson(key, storage) === null) {
    writeStored(key, NO_TRANSLATION, storage);
  }
}
