# TensorFlow examples: the digit recogniser predicts 2 for every hand-drawn number ([#3395](https://github.com/WolfSoko/wol-sok-mono/issues/3395))

## Goal

On `/tensorflowExamples/learnedDigits`, a digit the visitor draws is
recognised by the trained network about as well as an MNIST test digit:
different digits get different answers, and the answer does not depend on
where or how large the digit is drawn. Before the network is trained, the
page says so instead of showing a guess.

## Cause

Reproduced with Playwright, both against the dev server and in a harness that
runs the app's model and sketch code unchanged (digits 0, 1, 3, 4, 7 and 8,
drawn with the mouse):

1. **The drawing is classified by an untrained network.** The drawing card
   predicts every drawing, whether or not "Train Deep Neural Network" ran.
   The freshly initialised network answers one or two classes for almost
   every input (in the runs: `2 9 2 4 9 9`, `0 6 0 3 6 6`; which class
   depends on the random initialisation). The page gives no hint that
   training comes first.
2. **The drawn digit is not prepared like an MNIST digit.** MNIST digits are
   scaled to fit a 20 × 20 box and centred by their centre of mass in the
   28 × 28 image. `DrawDigitComponent` only shrinks the whole 280 × 280
   canvas to 28 × 28. A digit drawn smaller, or off the centre, reaches the
   network as a small or shifted shape it never saw in training, and the
   trained network then collapses to a few classes. Trained (91–92 % on 1000
   MNIST test digits), it answered:

   | drawn 0 1 3 4 7 8    | as is         | cropped, scaled to 20 px, centred by mass |
   | -------------------- | ------------- | ----------------------------------------- |
   | full canvas, centred | `0 1 3 4 7 8` | `0 1 3 4 7 8`                             |
   | half size, centred   | `9 1 7 4 7 1` | `0 1 3 4 7 8`                             |
   | small, top left      | `7 7 5 7 7 7` | `0 1 3 4 7 8`                             |
   | offset to the right  | `1 7 7 2 7 7` | `0 1 3 4 7 8`                             |

   (The dev-server run: full-size digits 5 of 6 right, the 7 read as 2.)

No regression from #3387/PR #3390 or a dependency update: the model and its
training data load and train as before (the "Predict 100" check reaches
91 of 100). The page loads without the #3387 error.

## Non-goals

- No new model architecture, no longer training, no saved weights.
- No redesign of the page; the cards, buttons and charts stay.
- The label dialog (`max="0"` on its number input) and the doubled
  "Last accuracy: last accuracy:" label are separate small bugs, raised to
  the manager as a follow-up.

## Decisions

- **Normalise the drawing like MNIST, in a pure function.**
  `toMnistImage(gray, size)` (`learned-digits/mnist-image.ts`) takes the
  canvas' full-resolution grayscale (0..1, `size × size`), crops the digit's
  bounding box, scales its longer side to 20 px by area averaging (keeping
  the aspect ratio) and shifts it so its centre of mass sits at the image
  centre, as MNIST was prepared. An empty drawing gives an empty image.
  Working from the full 280 × 280 pixels keeps the detail a small digit
  would lose in a 28 × 28 first step. Pure TypeScript, no canvas, so Jest
  covers it.
- **`DrawDigitComponent` emits the normalised image.** On mouse release it
  reads the canvas once (red channel, the stroke is white on black) and
  emits `toMnistImage(...)`; the `copy` to a 28 × 28 corner and the pixel
  blanking go.
- **Predict drawings only with a trained network.** The model service owns
  `isTrained` (it lives in the root injector, so the state survives leaving
  the page, unlike a component signal). `LearnedDigitsComponent` ignores
  drawings until then, and the drawing card says "Train the network first,
  then draw a digit." instead of "Draw to predict image!". The page-level
  `hasBeenTrained` signal is replaced by the service's.
- **Stroke stays as it is** (12 px on 280): after normalisation the stroke of
  a full-size digit is about 1.2–2 px, which the harness runs recognise; a
  manual check on the dev server confirms it before the PR.

## Acceptance

1. Unit (Jest): `toMnistImage` crops, scales the longer side to 20 px,
   centres by mass within half a pixel, keeps the aspect ratio, and returns
   an empty image for an empty drawing.
2. e2e (Playwright, `apps/angular-examples/e2e/tensorflow-examples.spec.ts`):
   before training, the drawing card shows "Train the network first" and a
   drawing gets no prediction.
3. On the dev server, after training, the digits 0, 1, 3, 4, 7 and 8 drawn
   clearly get different predictions and at least 4 of 6 are right, drawn at
   full size and drawn at half size off the centre (checked with Playwright
   mouse drawing, results in the PR).
4. The tensorflow pages still load without the error from #3387 (the
   existing e2e tests stay green).

## Open questions

None.
