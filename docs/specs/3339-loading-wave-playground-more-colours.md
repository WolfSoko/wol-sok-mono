# Spec: loading-wave playground: more colours ([#3339](https://github.com/WolfSoko/wol-sok-mono/issues/3339))

## Goal

The loading-wave playground (`/loadingWavePlayground`) offers many more
colours for the dots and for the accent (the lit dots and the wave), so a
visitor can see how the wave looks in the colours of their own app. Every
offered colour stays readable in the light and the dark theme, and a picker
takes any colour beyond the offered ones.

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

- No change to `@wolsok/loading-wave` (no lib change, no release of it).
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
   against `#0d0e11`. The chosen pairs measure 4.4:1 to 12.6:1. The spec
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
   input right after the listbox (`data-testid="color-custom"`,
   `data-testid="accent-custom"`, each with an `aria-label`). Changing the
   input picks the Custom chip and sets the colour; picking the Custom chip
   takes the input's current colour. Its start value is `#ff4081` for the
   dots and `#00bcd4` for the accent, so the two differ.
5. **The colour choices move out of the component** into
   `color-choices.ts` beside `shader-choices.ts`: the list, the label, the
   CSS value and the swatch colour of each choice. The component keeps only
   the picks. Reason: the component file grows with every option, and the
   list is data its spec checks on its own.
6. **The options JSON shows the CSS value as set** (`"color":
   "light-dark(#1565c0, #64b5f6)"`, `"var(--mat-sys-secondary)"` or the
   custom hex), so it can be copied into `provideLoadingWave` or
   `[wsLoadingWaveOptions]` as before.
7. **The portfolio says so.** The playground's entry in
   `apps/portfolio/src/app/projects.ts` ("… in your theme …") names the new
   colours in English and German, as the repo's rules ask for a noticeably
   changed page.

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
7. The playground's existing unit and e2e specs pass; lint and format pass.

## Open questions

- **Which colours (for the user).** Recommended: theme roles + fixed hues +
  custom picker, as above. Alternatives:
  - (b) Palettes: named pairs of dots and accent (say "Ocean": teal dots,
    blue accent) that one pick sets together, in addition to the two rows.
  - (c) Theme roles only (Primary, Secondary, Tertiary, Error, plus surface
    roles): the smallest change, keeps the rule that every colour is a theme
    token, but adds only two colours.
  - (d) Recommended set without the custom picker.
