# Plan: loading-wave playground: choose variants at the top, auto-cycle toggle, small controls on top ([#3333](https://github.com/WolfSoko/wol-sok-mono/issues/3333))

Spec: `docs/specs/3333-loading-wave-playground-choose-variants-at-the-top-auto-cycle-toggle-small-controls-on-top.md`.

All paths below `apps/angular-examples/src/app/feature/lazy/loading-wave-playground/`
unless they start with `apps/` or `docs/`.

## 1. The next variant, test first

- `variant-cycle.spec.ts`: `nextVariant` goes through the built-in shaders in
  order, wraps after the last, and moves from Custom (or an unknown name) to
  the first.
- `shader-choices.ts`: `SHADER_CHOICES`, `CUSTOM_PICK`, `ShaderChoice` and the
  entry-point constants move here from the component (review: the catalogue
  gets a file named after it); `variant-cycle.ts` holds
  `VARIANT_CYCLE_MS = 4000` and `nextVariant(current: string): string`.
- `npx nx test angular-examples --testPathPattern=loading-wave-playground`.

## 2. Picker and cycle at the top, test first

- `loading-wave-playground.component.spec.ts`: `pickShader` emits on the
  chip listbox (`data-testid="variant"`); new tests: the header card holds the
  picker with seven options and Ripple selected; with fake timers, the cycle
  toggle on advances Ripple → Circuit traces after 4 s and wraps after Spark
  front, off keeps the pick; a hand pick re-arms the full interval; picking
  Custom switches the cycle off; the small elements card comes before the
  stages in the DOM.
- `loading-wave-playground.component.ts`: `autoCycle` signal, the cycle
  `effect`, `pickVariant(name)` (Custom switches the cycle off); drop
  `MatSelectModule`, keep `MatChipsModule`.
- `.html`: header card (title, subtitle, chip listbox, cycle toggle) first;
  options card titled "Options" without the select; right column: small
  elements, then the two stages.
- `.scss`: header card spans `1 / -1`; listbox wraps.
- Commit `feat(angular-examples): pick and cycle loading wave variants at the top of the playground`.

## 3. e2e and portfolio

- `apps/angular-examples/e2e/po/loading-wave-playground.page.ts`: `pickShader`
  clicks the chip option by name; `apps/angular-examples/e2e/loading-wave-playground.spec.ts`:
  the picker is in the viewport on opening; the cycle changes the shown
  variant; small elements above the stages (bounding boxes).
- `apps/portfolio/src/app/projects.ts`: the playground entry names the cycling (en, de).
- Checks: `npx nx run-many -t test,lint,lint-templates,typecheck-specs -p angular-examples portfolio`,
  `npx nx build angular-examples -c production`, the playground's e2e spec.
- Commit `test(angular-examples): ...` and `docs(portfolio): ...`, or fold into one feat commit where the hook prefers.
