import { keepBox } from './layer-capture';

describe('keepBox', () => {
  it('blacks out what lies outside the box', () => {
    const layer = {
      label: 'cells',
      width: 3,
      height: 2,
      pixels: new Uint8Array(3 * 2 * 4).fill(9),
    };

    keepBox(layer, [1, 0, 2, 1]);

    const kept = Array.from({ length: 6 }, (_, i) => layer.pixels[i * 4]);
    expect(kept).toEqual([0, 9, 0, 0, 0, 0]);
  });
});
