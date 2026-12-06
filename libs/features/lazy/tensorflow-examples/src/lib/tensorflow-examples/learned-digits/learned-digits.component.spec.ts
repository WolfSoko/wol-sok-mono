import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { HeadlineAnimationService } from '@wolsok/headline-animation';
import { EMPTY } from 'rxjs';
import { LearnedDigitsModelService } from './learned-digits-model.service';
import { LearnedDigitsComponent } from './learned-digits.component';
import { MnistDataService } from './mnist-data.service';

// The sketch (p5) and the charts (vega-embed) ship as ES modules Jest does
// not load; stand-ins with the same selectors keep the page's template.
jest.mock('./draw-digit/draw-digit.component', () => {
  const { Component, output } =
    jest.requireActual<typeof import('@angular/core')>('@angular/core');
  @Component({ selector: 'feat-lazy-tensor-app-draw-digit', template: '' })
  class DrawDigitComponent {
    public readonly updatePixels = output<Float32Array>();
    public reset(): void {
      // nothing drawn
    }
  }
  return { DrawDigitComponent };
});
jest.mock('./draw-predictions/draw-predictions.component', () => {
  const { Component, Input, output } =
    jest.requireActual<typeof import('@angular/core')>('@angular/core');
  @Component({ selector: 'feat-lazy-tensor-draw-predictions', template: '' })
  class DrawPredictionsComponent {
    @Input() public batch: unknown;
    @Input() public predictions: unknown;
    @Input() public labels: unknown;
    @Input() public lossValues: unknown;
    @Input() public accuracyValues: unknown;
    public readonly imageClicked = output<number>();
  }
  return { DrawPredictionsComponent };
});

/** The page predicts a drawing once the visitor paused this long. */
const DRAWING_DEBOUNCE_MS = 1000;
const DATA_LOAD_DELAY_MS = 1500;

function setUp(training: boolean) {
  const model = {
    isTraining: signal(training),
    isTrained: signal(true),
    predictDrawing: jest.fn(),
    customPredictions: [7],
    testCustomBatch: null,
  };
  const dialog = {
    open: jest.fn(() => ({ afterClosed: () => EMPTY })),
  };
  TestBed.configureTestingModule({
    imports: [LearnedDigitsComponent],
    providers: [
      { provide: LearnedDigitsModelService, useValue: model },
      { provide: MnistDataService, useValue: { load: jest.fn() } },
      { provide: MatDialog, useValue: dialog },
      {
        provide: HeadlineAnimationService,
        useValue: { stopAnimation: jest.fn(), startAnimation: jest.fn() },
      },
    ],
  });
  const fixture = TestBed.createComponent(LearnedDigitsComponent);
  return { fixture, model, dialog };
}

describe('LearnedDigitsComponent', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('predicts no drawing while the network trains', () => {
    const { fixture, model, dialog } = setUp(true);
    fixture.detectChanges();

    fixture.componentInstance.nextDrawnImage(new Float32Array(784));
    jest.advanceTimersByTime(DRAWING_DEBOUNCE_MS);

    expect(model.predictDrawing).not.toHaveBeenCalled();
    expect(dialog.open).not.toHaveBeenCalled();
    fixture.destroy();
  });

  it('drops a drawing whose prediction falls into a training', () => {
    const { fixture, model } = setUp(false);
    fixture.detectChanges();

    fixture.componentInstance.nextDrawnImage(new Float32Array(784));
    model.isTraining.set(true);
    jest.advanceTimersByTime(DRAWING_DEBOUNCE_MS);

    expect(model.predictDrawing).not.toHaveBeenCalled();
    fixture.destroy();
  });

  it('predicts a drawing made once the training is done', () => {
    const { fixture, model } = setUp(true);
    fixture.detectChanges();
    const dropped = new Float32Array(784);
    const drawn = new Float32Array(784).fill(1);

    fixture.componentInstance.nextDrawnImage(dropped);
    jest.advanceTimersByTime(DRAWING_DEBOUNCE_MS);
    model.isTraining.set(false);
    fixture.componentInstance.nextDrawnImage(drawn);
    jest.advanceTimersByTime(DRAWING_DEBOUNCE_MS);

    expect(model.predictDrawing).toHaveBeenCalledTimes(1);
    expect(model.predictDrawing).toHaveBeenCalledWith(drawn);
    fixture.destroy();
  });

  it('says that the network is training', async () => {
    const { fixture } = setUp(true);
    fixture.detectChanges();
    jest.advanceTimersByTime(DATA_LOAD_DELAY_MS);
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      'Training the network… draw a digit once it is done.'
    );
    fixture.destroy();
  });
});
