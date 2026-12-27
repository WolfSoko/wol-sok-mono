# #3529 Portfolio (wolsok.de): a cool, distinctive favicon

Issue: [#3529](https://github.com/WolfSoko/wol-sok-mono/issues/3529).

## Goal

wolsok.de shows an icon of its own in the browser tab, in bookmarks and on an
iOS home screen, instead of the default `favicon.ico` it shares with
`fourier-analysis-remote` and `shader-examples-remote`.

## Non-goals

- No change to the icons of any other app, the two remotes included.
- No web app manifest: the portfolio is no PWA.
- No change to the page's header, its wordmark stays as it is.

## Decisions

![The icon at 16, 32 and 180 px on a light and a dark tab](3529-favicon-preview.png)

- **Motif: a geometric wolf's head**, for "WolfSoko" / wolsok. The left half is
  orange, the right half blue, with a pale muzzle, on a dark rounded tile. The
  colours are the site's own dark theme tokens (`styles.scss`): `#ff7a1a`
  (`--accent-warm`), `#3b82f6` (`--accent-cool`), `#0b0f14` (`--bg`), and
  `#f6f8fb` (the light `--bg`) for the muzzle.
  Compared at 16, 32 and 48 px on a light and a dark tab: a two-coloured "W"
  is readable but generic, a narrow head reads as a fox, and a head without
  the pale muzzle turns into a blot at 16 px.
- **Flat polygons, no gradients, no text.** They stay sharp at 16 px and the
  SVG needs no font.
- **One dark tile for both themes** rather than a `prefers-color-scheme`
  variant: the pale muzzle needs a dark ground, and the tile gives it one on
  a light tab too. On a dark tab the tile recedes and the head stays visible.
- **Three files in `apps/portfolio/public`:**
  - `favicon.svg`, the hand-written master, which current browsers use.
  - `favicon.ico` (16, 32 and 48 px), for browsers without SVG favicons and
    for clients that request `/favicon.ico` by name. It is linked with
    `sizes="32x32"`, so Chrome prefers the SVG.
  - `apple-touch-icon.png` (180 px, square corners, since iOS cuts its own,
    with the head drawn smaller so the rounding stays clear of the ears).
- **The `.ico` and the PNG are generated** from the SVG by
  `npx nx run portfolio:icons` (`tools/portfolio/generate-icons.ts`), on the
  helpers of `tools/icons/render-icons.ts`, as the other apps do.
- **All three are served `no-cache`.** Their names carry no hash, and
  `portfolio-cdk` otherwise uploads a file with a one-year max-age, so a later
  change would not reach returning visitors. `favicon.ico` is in
  `noCacheFiles` already; the two new files join it.

## Acceptance

1. The built `index.html` links the SVG, the `.ico` and the touch icon, and
   each linked file is in the build output (spec for the source, a check of
   the build for the output).
2. `favicon.ico` holds 16, 32 and 48 px images and differs from the default
   one of the remotes.
3. In the running build, Chromium loads all three with status 200, and the
   icon is recognisable at 16 px on a light and a dark ground (screenshot).
4. `portfolio-cdk` uploads the three files `no-cache` (spec).
5. After the deploy, wolsok.de serves the new files.

## Open questions

None.
