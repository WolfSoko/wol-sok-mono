# p5 requests translations from cdn.jsdelivr.net (#3306)

## Goal

No page that runs p5 (the `fourier-analysis-remote` on its own and in the
shell, and the shell's other p5 experiments) sends a request for p5's
friendly-error translations: none to `cdn.jsdelivr.net`, so no visitor IP goes
to a third party, and none to `/<language>.json` on our own origin, so the
console shows no 404.

## Cause, checked in the installed p5 2.4.0

`node_modules/p5/dist/fes-Dwprq5RO.js` (p5's `src/friendly_errors/fes.js`)
starts at module load: when `localStorage` holds no entry
`` `${navigator.language}-${VERSION}` ``, it fetches `./<language>.json` and
then `https://cdn.jsdelivr.net/npm/p5@<version>/translations/<language>/extracted.json`;
both fail, nothing is stored, and the next visit asks again.

The issue's first two fix directions do not hold:

- **The minified build:** `lib/p5.min.js` and `lib/p5.esm.min.js` contain the
  same two fetches. The module is not only the friendly error system: p5's
  core imports it (`dist/rendering-*.js` takes `TL` and `FES` from it,
  `dist/core/experimental.js` takes `FES`), so it is always evaluated.
- **`IS_MINIFIED`:** it only skips `friendly_errors_default(p5)` in
  `dist/app.js`; the fetch lives in the module that core imports anyway.
  Besides, `p5` is a shared package of Native Federation, built in its own
  esbuild run, where the app's `define` does not reach.

The third direction (serving the translations ourselves) would need a file
for every possible `navigator.language` on two hosts and their dev servers.

## Decision

**Fill p5's own translation cache before p5 loads.** When the entry
`` `${navigator.language}-${P5_VERSION}` `` is missing, the app writes `{}`
there, so p5 takes the cached path: `TL.addTranslations(lang, {})` adds
nothing, and every message stays the English text p5 bundles. This is what
visitors get today, since both downloads fail. An entry already there (a real
translation p5 cached earlier) stays as it is, unless it is no JSON, which
p5's own `JSON.parse` would fail on. Where the browser blocks `localStorage`,
p5 still asks jsdelivr; the privacy policy says so.

- A new lib `utils-p5-translations` (`libs/utils/p5-translations`, tag
  `utils`, alias `@wolsok/utils-p5-translations`) holds `P5_VERSION` and
  `skipP5TranslationDownload(language, storage)`, and writes through
  `@wolsok/utils-browser-storage` (coding rule 11). It does not import p5,
  so calling it loads nothing.
- Both apps call it at the top of `bootstrap.ts`, before Angular starts:
  the shell (`angular-examples`), which covers its own p5 experiments and the
  remote loaded inside it, and `fourier-analysis-remote` for its standalone
  site. Not in `main.ts`: the workspace libs are shared through Native
  Federation's import map, which exists only after `initFederation`. Every
  p5 import is in a lazily loaded route chunk, so p5 never runs before
  `bootstrap.ts`.
- `P5_VERSION` is written by hand (p5's `exports` map hides its
  `package.json`). A spec in `feat-lazy-fourier-analysis`, which imports p5
  and so is affected by every p5 bump, expects it to equal the installed
  p5's version (read from its `package.json`): a
  p5 upgrade fails that spec until the constant follows.
- The shell's privacy policy lists what the page keeps in the browser
  (section 3): the entry goes there, as strictly necessary and never leaving
  the device. The standalone remote has no privacy page of its own.

Rejected: a patch of p5's `dist` files (patch-package): it needs a
postinstall step and a new dependency, and Nx caches would not see the patch
as an input.

## Non-goals

- Changing the sketches or upgrading p5.
- Translating p5's error messages.
- Removing entries older p5 versions might have cached.

## Acceptance

1. The `fourier-analysis-remote` production build, served standalone, with
   `en-US` and with `de-DE` as browser language and an empty `localStorage`:
   no request to `cdn.jsdelivr.net`, none to `/en-US.json` or `/de-DE.json`,
   and no such 404 in the console (checked with Playwright).
2. The same in the shell's production build on the Fourier route.
3. The Fourier sketches still draw, and the specs of
   `feat-lazy-fourier-analysis` pass.
4. `skipP5TranslationDownload` writes `{}` only where nothing readable is
   stored (an entry p5 could not parse is replaced), and
   leaves a missing or refusing storage alone (unit specs).

## Open questions

None.
