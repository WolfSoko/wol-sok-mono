import { hasInk, MNIST_PIXELS, MNIST_SIZE, toMnistImage } from './mnist-image';

const CANVAS_SIZE = 280;

function canvasWithInk(
  left: number,
  top: number,
  width: number,
  height: number
): Float32Array {
  const gray = new Float32Array(CANVAS_SIZE * CANVAS_SIZE);
  for (let y = top; y < top + height; y++) {
    for (let x = left; x < left + width; x++) {
      gray[y * CANVAS_SIZE + x] = 1;
    }
  }
  return gray;
}

interface InkStats {
  width: number;
  height: number;
  centreX: number;
  centreY: number;
}

function inkStats(image: Float32Array): InkStats {
  let left = MNIST_SIZE;
  let right = -1;
  let top = MNIST_SIZE;
  let bottom = -1;
  let mass = 0;
  let massX = 0;
  let massY = 0;
  for (let y = 0; y < MNIST_SIZE; y++) {
    for (let x = 0; x < MNIST_SIZE; x++) {
      const value = image[y * MNIST_SIZE + x];
      if (value > 0) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        mass += value;
        massX += value * x;
        massY += value * y;
      }
    }
  }
  return {
    width: right - left + 1,
    height: bottom - top + 1,
    centreX: massX / mass,
    centreY: massY / mass,
  };
}

const IMAGE_CENTRE = (MNIST_SIZE - 1) / 2;

describe('toMnistImage', () => {
  it('returns an empty 28 x 28 image for an empty drawing', () => {
    const image = toMnistImage(
      new Float32Array(CANVAS_SIZE * CANVAS_SIZE),
      CANVAS_SIZE
    );

    expect(image).toHaveLength(MNIST_PIXELS);
    expect(hasInk(image)).toBe(false);
  });

  it('scales the longer side of the digit to 20 pixels, keeping its aspect ratio', () => {
    const image = toMnistImage(canvasWithInk(40, 90, 200, 100), CANVAS_SIZE);

    const stats = inkStats(image);
    expect(stats.width).toBe(20);
    expect(stats.height).toBe(10);
    expect(Math.max(...image)).toBeCloseTo(1);
  });

  it('enlarges a small digit drawn in a corner and centres it by its mass', () => {
    const image = toMnistImage(canvasWithInk(0, 0, 40, 40), CANVAS_SIZE);

    const stats = inkStats(image);
    expect(stats.width).toBe(20);
    expect(stats.height).toBe(20);
    expect(Math.abs(stats.centreX - IMAGE_CENTRE)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(stats.centreY - IMAGE_CENTRE)).toBeLessThanOrEqual(0.5);
  });

  it('keeps a thin stroke as a thin, centred stroke', () => {
    const image = toMnistImage(canvasWithInk(250, 60, 12, 200), CANVAS_SIZE);

    const stats = inkStats(image);
    expect(stats.height).toBe(20);
    expect(stats.width).toBeLessThanOrEqual(2);
    expect(Math.abs(stats.centreX - IMAGE_CENTRE)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(stats.centreY - IMAGE_CENTRE)).toBeLessThanOrEqual(0.5);
  });

  it('keeps a digit that touches the bottom right edge of the drawing', () => {
    const image = toMnistImage(canvasWithInk(268, 258, 12, 22), CANVAS_SIZE);

    expect(image.every((value) => Number.isFinite(value))).toBe(true);
    const stats = inkStats(image);
    expect(stats.height).toBe(20);
    expect(Math.abs(stats.centreY - IMAGE_CENTRE)).toBeLessThanOrEqual(0.5);
  });

  it('refuses a drawing whose pixel count does not match its size', () => {
    expect(() => toMnistImage(new Float32Array(10), CANVAS_SIZE)).toThrow(
      RangeError
    );
  });
});
