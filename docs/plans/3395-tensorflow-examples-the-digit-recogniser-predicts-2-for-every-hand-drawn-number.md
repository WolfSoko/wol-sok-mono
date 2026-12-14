# Plan: the digit recogniser predicts 2 for every hand-drawn number ([#3395](https://github.com/WolfSoko/wol-sok-mono/issues/3395))

Spec: `docs/specs/3395-tensorflow-examples-the-digit-recogniser-predicts-2-for-every-hand-drawn-number.md`.

Branch `claude/epic-allen-40ccim` off `main`, one PR "Closes #3395".
All code in `libs/features/lazy/tensorflow-examples/src/lib/tensorflow-examples/learned-digits/`.

1. **Spec and plan.** Commit `docs(feat-lazy-tf-examples): …` with
   both files (scope: the lib's Nx project name).
2. **MNIST normalisation, test first.** `mnist-image.spec.ts`: empty input
   gives 784 zeros; a filled 200 × 100 rectangle on a 280 canvas comes out
   20 × 10 px; a small square in a corner ends up centred (centre of mass
   13.5 ± 0.5 on both axes); a thin line keeps its aspect ratio. Then
   `mnist-image.ts` (`toMnistImage`, named constants for 28 and 20). Run
   `npx nx test feat-lazy-tf-examples`. Commit `fix(feat-lazy-tf-examples): …`.
3. **Use it in the sketch.** `draw-digit.component.ts`: read the canvas'
   grayscale on mouse release and emit `toMnistImage`; drop the 28 × 28
   copy and pixel blanking. Commit.
4. **Training gate, e2e first.** e2e test in `tensorflow-examples.spec.ts`:
   before training the drawing card shows "Train the network first" and a
   mouse drawing shows no "Prediction:". Then `isTrained` signal in
   `LearnedDigitsModelService` (set after `train()`), the component reads it,
   ignores drawings until trained, template text switches. Run the e2e on
   the dev server. Commit.
5. **Manual acceptance.** Playwright script against the dev server: train,
   draw 0 1 3 4 7 8 full size and half size off centre, record predictions
   for the PR.
6. **Checks.** `npx oxfmt` on touched files; `npx nx affected -t
   lint,lint-templates,test,typecheck-specs`; push; PR.
