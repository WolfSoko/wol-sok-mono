import { LitImage } from './lit-image';

describe('LitImage', () => {
  it('is not biased by pixels that an interrupted pass gave more samples', () => {
    const image = new LitImage(2, 1);
    image.addRows(
      0,
      new Float32Array([0.2, 0.2, 0.2, 10, 1, 1, 0.8, 0.8, 0.8, 30, 3, 1])
    );
    const before = image.stats();
    // the interrupted pass reached the first pixel only
    image.addRows(0, new Float32Array([0.2, 0.2, 0.2, 10, 1, 1]));
    expect(image.at(0)?.color[0]).toBeCloseTo(0.2);
    expect(image.at(1)?.color[0]).toBeCloseTo(0.8);
    expect(image.stats()).toEqual(before);
    expect(before).toMatchObject({ stepsPerPixel: 20, raysPerPixel: 2 });
  });

  it('has nothing to show before the first sample', () => {
    expect(new LitImage(1, 1).at(0)).toBeNull();
  });
});
