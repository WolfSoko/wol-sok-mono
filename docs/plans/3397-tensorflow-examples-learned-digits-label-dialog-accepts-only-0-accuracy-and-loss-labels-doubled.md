# Plan: learned digits: label dialog, doubled labels, training state ([#3397](https://github.com/WolfSoko/wol-sok-mono/issues/3397))

Spec: `docs/specs/3397-tensorflow-examples-learned-digits-label-dialog-accepts-only-0-accuracy-and-loss-labels-doubled.md`.

Branch `claude/epic-allen-czgue2` off `main`, one PR "Closes #3397". Code in
`libs/features/lazy/tensorflow-examples/src/lib/tensorflow-examples/learned-digits/`
(project `feat-lazy-tf-examples`).

1. **Spec and plan.** Commit `docs(feat-lazy-tf-examples): …`.
2. **Dialog range, test first.** `ask-for-number-dialog.component.spec.ts`:
   0 and 9 valid with "Ok" enabled; -1 and 10 invalid with "Ok" disabled.
   Then the template (`max="9"`, `step="1"`, `#drawnModel="ngModel"`,
   `mat-error`, "Ok" disabled on invalid). Commit `fix(…)`.
3. **Labels, test first.** `training-labels.spec.ts` for
   `lastAccuracyLabel`/`lastLossLabel` (last value, two decimals, one prefix,
   `null` for an empty list). Then `training-labels.ts`, the component's
   signals and the template. Commit `fix(…)`.
4. **Training state, test first.** `learned-digits-model.service.spec.ts`:
   a training whose batch source throws rejects and leaves `isTraining`
   false and `isTrained` false. `learned-digits.component.spec.ts`: with a
   fake model service in training, a drawing is not predicted after the
   debounce, and the card shows the training text. Then `try`/`finally` in
   the service and the component, the guard and the template text. Commit
   `fix(…)`.
5. **Checks.** `npx oxfmt` on touched files; `npx nx run-many -p
   feat-lazy-tf-examples -t lint,lint-templates,test,typecheck-specs`; e2e
   `tensorflow-examples.spec.ts` against the dev server; push; PR; review.
