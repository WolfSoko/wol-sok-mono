# Spec: loading-wave playground: choose variants at the top, auto-cycle toggle, small controls on top ([#3333](https://github.com/WolfSoko/wol-sok-mono/issues/3333))

## Goal

On opening `/loadingWavePlayground` the visitor sees, without scrolling, which
variant of the loading wave is shown and can pick another one, or switch on a
toggle that cycles through the variants by itself. The small elements (the
buttons, the chip and the spinners that carry the wave, added by
[#3276](https://github.com/WolfSoko/wol-sok-mono/issues/3276)) sit above the
two large stages instead of below them.

## Today

- `apps/angular-examples/src/app/feature/lazy/loading-wave-playground/`:
  a two-column grid. Left, the card "Loading wave playground" with title,
  subtitle and every option; the shader is a `mat-select` ("Shader of the
  WebGL stage", `data-testid="shader"`) near the bottom of that card, below
  ten other controls, so on a laptop screen it sits below the fold.
- Right, the shader stage, the 2D canvas stage, and below them the card
  "Small elements" (`data-testid="small-elements"`): three buttons, a chip and
  spinners of 24, 40 and 64 px. On a narrow screen (one column) it is the last
  thing on the page.
- Variants: six built-in shaders (`SHADER_CHOICES`: Ripple, Circuit traces,
  Data bus, Die scan, Signal trace, Spark front) and "Custom", which opens the
  GLSL editor below the grid.

## Non-goals

- Changing `@wolsok/loading-wave` itself (no lib change, no release of it).
- New options, new shaders, or cycling the other options (origin, colours).
- Remembering the picked variant or the toggle between visits.
- Changing the 2D canvas stage: it keeps drawing without a shader.

## Decisions

1. **A "variant" is a shader choice.** The variants of the loading wave are
   what the playground's shader picker offers: the six built-in shaders and
   Custom. They are what makes the wave look different; the other options
   tune a variant. (The issue does not name them; see open questions.)
2. **The picker moves into a header card at the top, spanning both columns.**
   The card takes the page's title and subtitle (from today's options card,
   which becomes "Options") and holds the variant picker and the cycle
   toggle. Reason: the first thing on the page, on every screen width, without
   scrolling.
3. **The picker is a single-select chip listbox** (`mat-chip-listbox` with a
   `mat-chip-option` per variant, `data-testid="variant"`), not the
   `mat-select`, which is removed, so there is one picker. Chips show every
   variant at once and wrap on a narrow screen; a select hides them behind a
   click and a button-toggle group does not wrap. Clicking the picked chip
   again leaves it picked (the listbox then names no value, and the playground
   selects the chip again), so one variant is always picked; every chip stays
   selectable, since Material drops `aria-selected` from a chip that is not.
4. **The toggle "Cycle variants"** (`mat-slide-toggle`,
   `data-testid="cycle"`) is off on opening. While it is on, the playground
   picks the next built-in shader in the picker's order every
   `VARIANT_CYCLE_MS` (4 s), after the last one the first again. Each pick,
   by hand or by the cycle, shows its variant for a full interval. Off, the
   picked variant stays. Reason for off by default: the visitor first sees one
   variant calmly and the page's existing e2e checks stay deterministic.
5. **Custom is not part of the cycle.** Picking Custom by hand switches the
   cycle off, so the editor does not vanish while typing; switching the cycle
   on while Custom is picked moves to the first built-in shader after one
   interval.
6. **The next variant is a pure function** (`nextVariant(current)` in
   `variant-cycle.ts`, with its own spec); the component only runs the timer
   in an `effect` that re-arms a `setTimeout` on every pick and clears it on
   cleanup. Zoneless, no RxJS needed.
7. **The small elements card moves above the stages** in the right column
   (one column: below the options card, above the stages). It keeps its
   content and `data-testid`.
8. **The portfolio's entry** for the playground (`apps/portfolio/src/app/projects.ts`)
   mentions the cycling in both languages, as the CLAUDE.md asks for a
   noticeable change of a listed page.

## Acceptance

1. On opening the playground (1280×720 viewport) the variant picker with all
   seven variants is visible without scrolling, with Ripple selected; picking
   another variant changes the shader the shader stage and the small elements
   draw with.
2. With "Cycle variants" on, the variant changes by itself every 4 s to the
   next built-in shader, wrapping after Spark front; switched off, the picked
   variant stays.
3. Picking Custom switches the cycle off and opens the editor; the custom
   fragment still applies as before.
4. The small elements card stands above the two stages (in the DOM and on
   screen).
5. Unit specs, e2e specs, lint, template lint, spec typecheck and the
   production build (with its budgets) of `angular-examples` pass; the
   portfolio's specs pass.

## Open questions

- If "Varianten" meant something other than the shaders (the origins, say),
  the picker would cycle those instead; the spec takes the shaders, since
  they are what the playground already calls its look choices.
