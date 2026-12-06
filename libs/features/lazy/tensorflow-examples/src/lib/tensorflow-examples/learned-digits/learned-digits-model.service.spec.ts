import { TestBed } from '@angular/core/testing';
import { LearnedDigitsModelService } from './learned-digits-model.service';
import { MnistDataService } from './mnist-data.service';

describe('LearnedDigitsModelService', () => {
  it('clears the training state when a training fails', async () => {
    const failure = new Error('WebGL context lost');
    TestBed.configureTestingModule({
      providers: [
        {
          provide: MnistDataService,
          useValue: {
            nextTrainBatch: () => {
              throw failure;
            },
          },
        },
      ],
    });
    const service = TestBed.inject(LearnedDigitsModelService);

    await expect(service.train()).rejects.toBe(failure);

    expect(service.isTraining()).toBe(false);
    expect(service.isTrained()).toBe(false);
  });
});
