# utils-p5-translations

Keeps p5 from downloading the translations of its friendly error messages
([#3306](https://github.com/WolfSoko/wol-sok-mono/issues/3306)).

When p5 is evaluated, it looks for a cached translation in `localStorage`
under `<navigator.language>-<p5 version>`; without one it fetches
`./<language>.json` from the page's origin and then
`cdn.jsdelivr.net/npm/p5@<version>/translations/…`, which sends the visitor's
IP to a third party, fails with two 404s and repeats on every visit. The
module doing that is imported by p5's core, so neither the minified build nor
`IS_MINIFIED` leaves it out.

- `skipP5TranslationDownload(language?, storage?)` (by default
  `navigator.language` and `deviceStorage()`): stores an empty
  translation (`{}`) under that key where nothing is stored yet, so p5 takes
  its cached path and prints the English messages it bundles. An entry p5
  could not parse (empty, cut short) is replaced. Call it before
  p5 is evaluated: at the top of an app's `bootstrap.ts` (after
  `initFederation`, which the shared libs need).
- `P5_VERSION`: the p5 version the key names. A spec of
  `feat-lazy-fourier-analysis` keeps it equal to the installed p5's version,
  so a p5 upgrade fails there until it follows.

The lib imports nothing from p5, so calling it loads no p5 code.
