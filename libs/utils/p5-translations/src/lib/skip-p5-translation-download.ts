import {
  type KeyValueStorage,
  readStored,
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
 * empty one where nothing is stored, so p5 reads that instead. Must run
 * before p5 is evaluated; a missing or refusing storage is left as it is.
 *
 * @param language the browser's `navigator.language`, as p5 reads it
 */
export function skipP5TranslationDownload(
  language: string,
  storage: KeyValueStorage | undefined
): void {
  const key = `${language}-${P5_VERSION}`;
  if (readStored(key, storage) === null) {
    writeStored(key, NO_TRANSLATION, storage);
  }
}
