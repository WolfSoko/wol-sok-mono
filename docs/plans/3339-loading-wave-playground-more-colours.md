# Plan: loading-wave playground: more colours ([#3339](https://github.com/WolfSoko/wol-sok-mono/issues/3339))

Spec: `docs/specs/3339-loading-wave-playground-more-colours.md`.

All paths below `apps/angular-examples/src/app/feature/lazy/loading-wave-playground/`
unless they start with `apps/` or `docs/`.

## 1. The colour catalogue, test first

- `color-choices.spec.ts`: the dots' list starts with the unset "Text", the
  accent's with the unset "Dots"; both then hold the same theme roles
  (Primary, Secondary, Tertiary, Error, each `var(--mat-sys-<role>)`), fixed
  hues (Blue, Teal, Green, Amber, Orange, Pink, Violet) and end with Custom;
  every hue's light value has a contrast of at least 3:1 against `#ffffff`
  and its dark value against `#0d0e11` (a WCAG contrast helper inside the
  spec); a hue's CSS value is `light-dark(<light>, <dark>)`; ids are unique.
- `color-choices.ts`: `ColorChoice` (`id`, `label`, `value` as the CSS
  string or `undefined`, `swatch` for the chip), `COLOR_CHOICES`,
  `ACCENT_CHOICES`, `CUSTOM_COLOR` (the Custom chip's id) and the custom start
  colours; the constants leave the component.
- `npx nx test angular-examples --testPathPatterns=loading-wave-playground`.

## 2. Swatch chips and the custom input, test first

- `loading-wave-playground.component.spec.ts`: a `pickColor(fixture,
  testId, id)` helper on the chip listbox replaces `pickToggle` for colour
  and accent; new tests: each row lists the spec's choices in order with
  the unset one picked; picking a theme role and a hue sets `color` /
  `accentColor` on both stages, the small elements and the spinners and in
  the options JSON; the colour input picks Custom and passes its hex;
  picking Custom takes the input's colour; clicking the picked chip again
  keeps it picked. The old "offers only theme colours" test goes (step 1
  covers the rule).
- `loading-wave-playground.component.ts`: a pick signal per row
  (`colorPick`, `accentPick`) and a custom colour signal per row; `color` and
  `accentColor` in `options` are set from them through one
  `onColorChange(row, change)` / `onCustomColor(row, hex)` pair, with the
  keep-picked handling of the variant listbox shared, not copied.
- `.html`: the two `mat-button-toggle-group`s become `mat-chip-listbox`es
  (same `data-testid`s) with a `matChipAvatar` swatch per chip, followed by
  `<input type="color">` (`data-testid="color-custom"` / `accent-custom`,
  `aria-label`).
- `.scss`: round swatch (border in `--mat-sys-outline` so a pale colour
  shows), the colour input sized like a chip.
- Commit `feat(angular-examples): more colours in the loading wave playground`.

## 3. Example shaders, test first

- `example-shaders/example-shaders.spec.ts`: each example keeps the
  contract (defines `wsShade`, no `#version`/`main`/`ws_` uniform, no
  `${`), and the rest state reads no `ws_time` unguarded (every `ws_time`
  sits behind the shader's `motionTime()` helper, which is 0 at
  `ws_wave == 0`).
- `example-shaders/aurora.shader.ts`, `rainfall.shader.ts`,
  `fireflies.shader.ts`, `ink-bloom.shader.ts`: one `LoadingWaveShader`
  each.
- `shader-choices.ts`: `ShaderChoice.entryPoint` becomes optional (an
  example has none); the four examples follow the built-in ones.
- `loading-wave-playground.component.spec.ts`: the picker lists eleven
  variants; picking an example passes its shader to the shader stage and the
  small elements and shows `shader: { fragment: … }`; the cycle goes from
  Spark front to Aurora and wraps after Ink bloom; "Edit in Custom" shows for
  an example only and puts its fragment into the editor and the stage with
  Custom picked.
- `variant-cycle.spec.ts`: the order includes the examples.
- `loading-wave-playground.component.ts`/`.html`: `pickedChoice` replaces
  `builtInPick`; `shaderOption` prints the import for a built-in and the
  fragment for an example or Custom; `editExample()`.
- Commit `feat(angular-examples): example shaders in the loading wave playground`.

## 4. e2e, portfolio, checks

- e2e: the WebGL check runs for every variant of the picker, examples
  included; "Edit in Custom" opens the editor with the picked example.
- `apps/angular-examples/e2e/po/loading-wave-playground.page.ts`: `color(label)`
  and `accent(label)` chip locators; `apps/angular-examples/e2e/loading-wave-playground.spec.ts`:
  picking "Teal" for the dots selects the chip and shows the `light-dark(…)`
  value in the options JSON.
- `apps/portfolio/src/app/projects.ts`: the playground entry names the
  colours and the example shaders (en, de).
- Checks: `npx nx format:write`, `npx nx run-many -t test,lint,lint-templates,typecheck-specs -p angular-examples portfolio`,
  `npx nx build angular-examples -c production` (budgets, lazy shaders check),
  the playground's e2e spec against a local dev server.
- Hand check with Playwright: a hue in the dark and the light theme on both
  stages; screenshots go into the PR.
- Commit `test(angular-examples): …` and `docs(portfolio): …`, or fold into
  the feat commit where the hook prefers.
