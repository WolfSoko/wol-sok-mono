# Spec: loading-wave playground: more colours ([#3339](https://github.com/WolfSoko/wol-sok-mono/issues/3339))

## Goal

The loading-wave playground (`/loadingWavePlayground`) offers many more
colours for the dots and for the accent (the lit dots and the wave), so a
visitor can see how the wave looks in the colours of their own app. Every
offered colour stays readable in the light and the dark theme, and a picker
takes any colour beyond the offered ones.

Added on approval (request 2154): the playground also offers **more
shaders**, custom shader examples in a style totally different from the
built-in ones, which a visitor can open in the custom editor as a starting
point.

## Today

- `apps/angular-examples/src/app/feature/lazy/loading-wave-playground/`:
  the card "Options" ends with two `mat-button-toggle-group`s:
  - "Colour" (`data-testid="color"`, option `color`): Text (unset, the
    stage's text colour), Primary, Tertiary.
  - "Accent" (`data-testid="accent"`, option `accentColor`): Dots (unset, the
    dots' colour), Primary, Tertiary.
- Primary and Tertiary are theme tokens (`var(--mat-sys-primary)`,
  `var(--mat-sys-tertiary)`), so they show in both themes; a unit spec
  ("offers only theme colours …") keeps every choice a `--mat-sys-*` token.
- The choices are constants in `loading-wave-playground.component.ts`. Both
  stages, the buttons, the chip and the spinners take the same `color` and
  `accentColor` from the playground's `options` signal.
- `@wolsok/loading-wave` already takes any CSS colour, variables and
  functions included (`core/src/dot-color.ts` resolves it inside the host
  through `getComputedStyle`), so no lib change is needed.

## Non-goals

- No change to `@wolsok/loading-wave` (no lib change, no release of it):
  the example shaders stay in the playground.
- No colours for the stage backgrounds, the buttons or the page.
- No remembering the picked colours between visits.
- No colour cycling (the variant cycle of
  [#3333](https://github.com/WolfSoko/wol-sok-mono/issues/3333) stays
  shader-only).
- No change to the full-screen loading screen
  ([#3335](https://github.com/WolfSoko/wol-sok-mono/issues/3335), worked on
  at the same time).

## Decisions

1. **Three kinds of colour, the same list for dots and accent.**
   - **Theme roles:** Primary, Secondary, Tertiary, Error
     (`var(--mat-sys-<role>)`). Secondary and Error are new. They follow the
     theme and show what the wave looks like in an app that uses Material's
     system colours.
   - **Fixed hues:** Blue, Teal, Green, Amber, Orange, Pink, Violet. Each is a
     `light-dark(<light theme>, <dark theme>)` pair of hex colours, so it
     stays readable on the stage in both themes (`angular-examples` sets
     `color-scheme` per theme in `styles.scss`, which `light-dark()` follows).
     A deeper shade on the light surface (`#ffffff`), a lighter one on the
     dark surface (`#0d0e11`, azure neutral 4, the stages'
     `--mat-sys-surface-container-lowest`). Reason: a single hex is either
     too pale on white or too dark on black.
   - **Custom:** a native colour input (`<input type="color">`) next to the
     choices, for any colour. Angular Material has no colour picker; the
     browser's own is accessible and needs no dependency. A custom colour is
     one hex for both themes, the visitor's own choice.
     The unset first choice stays: "Text" for the dots, "Dots" for the accent.
2. **Contrast is a rule, checked by a spec.** Every fixed hue has a contrast
   of at least 3:1 (WCAG 1.4.11, non-text contrast) against the stage's
   surface in its theme: its light value against `#ffffff`, its dark value
   against `#0d0e11`. The rule and the spec's threshold are 3:1, one number; 4.4:1 (Orange on white) is only the lowest the chosen pairs happen to measure, up to 12.6:1, not a second rule. The spec
   "offers only theme colours" is replaced by this check plus one that every
   theme role is a `--mat-sys-*` token.
3. **The pickers become swatch chip listboxes.** Twelve choices do not fit a
   button-toggle group in the 24 rem column (it does not wrap). Each row
   becomes a single-select `mat-chip-listbox` (keeping `data-testid="color"`
   and `data-testid="accent"`), one `mat-chip-option` per choice with its
   name and a round swatch in that colour as `matChipAvatar`; the swatch of
   the unset choice shows `currentColor`. The chips wrap. As in the variant
   picker, clicking the picked chip again keeps it picked, and every chip
   stays selectable (Material drops `aria-selected` from one that is not).
4. **Custom is a chip too.** The row's last chip is "Custom", with the colour
   input right after the listbox (`data-testid="custom-input"` inside its row's
   `data-testid="color"` or `"accent"`, each with an `aria-label`). Changing the
   input picks the Custom chip and sets the colour; picking the Custom chip
   takes the input's current colour. Its start value is `#ff4081` for the
   dots and `#00bcd4` for the accent, so the two differ.
5. **The colour choices move out of the component** into
   `color-choices.ts` beside `shader-choices.ts`: the list, the label and
   the CSS value of each choice. The picker shows that value as the chip's
   swatch and derives the picked chip from the colour it is given, so a
   colour set from outside shows too. Reason: the component file grows with every option, and the
   list is data its spec checks on its own.
6. **The options JSON shows the CSS value as set** (`"color":
   "light-dark(#1565c0, #64b5f6)"`, `"var(--mat-sys-secondary)"` or the
   custom hex), so it can be copied into `provideLoadingWave` or
   `[wsLoadingWaveOptions]` as before.
7. **The portfolio says so.** The playground's entry in
   `apps/portfolio/src/app/projects.ts` ("… in your theme …") names the new
   colours in English and German, as the repo's rules ask for a noticeably
   changed page.

8. **Four example shaders, in a nature and paint style.** The built-in
   shaders are all electronics (circuit traces, a data bus, a die scan, an
   oscilloscope, sparks) or water (the ripple). The examples are organic and
   painterly instead, and none of them draws the dot grid as dots:
   - **Aurora:** soft curtains of light hanging from the top; behind the
     front they sway and shimmer, ahead of it they rest as a faint still
     veil.
   - **Rainfall:** slanted rain streaks in lanes; behind the front they fall
     and brighten, ahead of it a few faint still streaks.
   - **Fireflies:** a soft glowing mote in most cells of a loose grid, jittered; behind the
     front they drift on small loops and pulse in the accent, ahead of it
     they glow dimly in place.
   - **Ink bloom:** the wave soaks into paper like ink: the lit area fills
     with soft pigment with a ragged, noisy edge and a stronger rim in the accent
     where the ink dries; a faint grain over the paper.
     Each follows the lib's contract (README "The contract"): straight RGBA
     drawn with alpha over the host, colours from `ws_color`, `ws_accent` and
     `ws_ink`, and at `ws_wave == 0` a still resting state that does not read
     `ws_time`.
9. **The examples live in the playground, not the lib.** Each is a
   `LoadingWaveShader` in `example-shaders/<name>.shader.ts` of the
   playground folder. Reason: the issue's non-goal keeps the lib unchanged
   (and [#3335](https://github.com/WolfSoko/wol-sok-mono/issues/3335) works
   on it at the same time); they are examples of one's own shader, which is
   exactly what a playground fragment is.
10. **They are variants like the built-in ones.** They follow the built-in
    shaders in the variant picker (before Custom) and take part in "Cycle
    variants". `SHADER_CHOICES` keeps both kinds; a built-in choice names its
    entry point, an example has none. For an example the shader line below
    the options JSON shows `shader: { fragment: "…" }` with its fragment, as
    for Custom.
11. **"Edit in Custom" opens an example in the editor.** While an example is
    picked, a button `Edit in Custom` (`data-testid="edit-example"`) next to
    the cycle toggle copies its fragment into the custom editor, applies it
    and picks Custom (which stops the cycle, as before). Reason: the
    examples are starting points for one's own shader.

## Acceptance

1. The "Colour" and "Accent" rows each offer: the unset choice, Primary,
   Secondary, Tertiary, Error, Blue, Teal, Green, Amber, Orange, Pink,
   Violet, and Custom with a colour input.
2. Picking any choice in "Colour" sets `color`, in "Accent" sets
   `accentColor`, on the shader stage, the 2D canvas stage, the buttons, the
   chip and the spinners; the options JSON shows it.
3. Changing a colour input picks its Custom chip and passes the hex to every
   wave; picking Custom takes the input's colour.
4. Every fixed hue has a contrast of at least 3:1 on the stage in both
   themes (unit spec).
5. Clicking the picked chip again keeps it picked.
6. In the running app, a fixed hue changes the wave's colour on both stages
   in the dark and the light theme (checked by hand with Playwright and a
   screenshot in the PR).
7. The picker offers Aurora, Rainfall, Fireflies and Ink bloom after the
   built-in shaders; each draws with WebGL on SwiftShader (e2e, like the
   built-in ones), and the cycle runs through them too.
8. Each example's fragment keeps the contract (unit spec): defines
   `wsShade`, no `#version`, `main` or `ws_` uniform of its own, no `${`
   (a plain literal).
9. "Edit in Custom" shows for an example only, and puts its fragment into
   the editor and on the shader stage with Custom picked.
10. The playground's existing unit and e2e specs pass; lint and format
    pass.

## Decided questions

- **Which colours:** (a), theme roles + fixed hues + custom picker
  (request 2154, approved).
- **More shaders:** asked for in the same answer; decisions 8 to 11.
