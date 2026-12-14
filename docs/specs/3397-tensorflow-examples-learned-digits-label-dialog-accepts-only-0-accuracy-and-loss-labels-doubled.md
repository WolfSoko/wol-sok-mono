# TensorFlow examples, learned digits: label dialog accepts only 0, accuracy and loss labels doubled ([#3397](https://github.com/WolfSoko/wol-sok-mono/issues/3397))

## Goal

On `/tensorflowExamples/learnedDigits` (angular-examples):

1. The "Which number did you draw?" dialog takes every digit from 0 to 9 and
   flags anything else.
2. The accuracy and loss labels under the charts carry their prefix once:
   "Last accuracy: 91.00%", "Last loss: 0.31".
3. A training that fails leaves the page usable: the Train button is enabled
   again without a reload.
4. While a training runs, a drawing gets no prediction, and the drawing card
   says that the network is training.

Points 3 and 4 are the owner's addition in the issue's comment (found during
PR [#3402](https://github.com/WolfSoko/wol-sok-mono/pull/3402)).

## Non-goals

- The predictions themselves (that was [#3395](https://github.com/WolfSoko/wol-sok-mono/issues/3395)).
- No other change to the dialog, the charts or the page layout.

## Decisions

- **Dialog range through Angular's validators.** The input gets `min="0"
  max="9"` and `step="1"`. With `ngModel`, Angular's `MinValidator` and
  `MaxValidator` mark a value outside the range invalid, so the
  `mat-form-field` shows its error state and a `mat-error` ("Enter a digit from
  0 to 9."); the "Ok" button is disabled while the value is empty or invalid,
  so an out-of-range number cannot be saved as the label.
- **The label text is built in one place.** Pure functions
  `lastAccuracyLabel(values)` and `lastLossLabel(values)`
  (`draw-predictions/training-labels.ts`) return the whole text with its
  prefix, or `null` for no values; the template prints the value only. Pure
  functions are testable without vega or tfjs.
- **Labels become signals.** `DrawPredictionsComponent` sets them after an
  `await` inside an OnPush component in a zoneless app; a plain field set
  there is not guaranteed to render. `computed()` from an input signal is not
  possible without turning the component's `@Input`s into signal inputs,
  which is a larger change than this issue; a `signal()` set where the field
  was set keeps the change local.
- **`train()` clears `isTraining` in `finally`.** `isTrained` is set only
  after a training that completed. The component's `train()` restarts the
  headline animation in `finally` too, so a failed training does not leave it
  stopped; the error still propagates (it is reported as before).
- **No predictions while training.** `LearnedDigitsComponent` ignores
  drawings while `isTraining()` is set, both when the drawing arrives and
  when the debounced prediction would run (a drawing made just before the
  training started). The drawing card shows "Training the network… draw a
  digit once it is done." instead of the prediction text.

## Acceptance

- In the dialog, each digit 0 to 9 can be entered without an error, and "Ok"
  accepts it. -1 and 10 show the error and "Ok" stays disabled.
- After training, the accuracy label reads "Last accuracy: NN.NN%" and the
  loss label "Last loss: N.NN"; each prefix appears once.
- After a training that throws, `isTraining` is false (the Train button
  enabled) and `isTrained` unchanged (unit test of the service).
- While `isTraining()` is set, a drawing is not predicted and the card shows
  the training text (unit test of the component; on the page the button
  turns disabled and the text appears while training).

## Open questions

None.
