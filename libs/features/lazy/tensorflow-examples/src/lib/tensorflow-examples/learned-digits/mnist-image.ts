/** Width and height of an MNIST image in pixels. */
export const MNIST_SIZE = 28;
export const MNIST_PIXELS = MNIST_SIZE * MNIST_SIZE;

/** MNIST scales every digit so its longer side fits this box. */
const DIGIT_BOX_SIZE = 20;

interface InkBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Bitmap {
  pixels: Float32Array;
  width: number;
  height: number;
}

/** How much of each source pixel falls into one target pixel along an axis. */
interface SourceShare {
  source: number;
  weight: number;
}

/**
 * Prepares a drawn digit the way the MNIST digits were prepared: crops it to
 * the bounding box of its ink, scales the longer side to 20 pixels (keeping
 * the aspect ratio, averaging over the area each target pixel covers) and
 * places it in a 28 x 28 image with its centre of mass in the middle.
 *
 * @param gray the drawing as `size x size` intensities (0 = background, 1 = ink), row by row
 * @param size width and height of the drawing in pixels
 * @returns the 28 x 28 image, row by row; empty when the drawing holds no ink
 */
export function toMnistImage(gray: Float32Array, size: number): Float32Array {
  if (gray.length !== size * size) {
    throw new RangeError(
      `Expected ${size * size} pixels for a ${size} x ${size} drawing, got ${gray.length}.`
    );
  }
  const bounds = inkBounds(gray, size);
  if (!bounds) {
    return new Float32Array(MNIST_PIXELS);
  }
  return centreByMass(scaleToDigitBox(gray, size, bounds));
}

/** Whether an image holds any ink. */
export function hasInk(image: Float32Array): boolean {
  return image.some((value) => value > 0);
}

function inkBounds(gray: Float32Array, size: number): InkBounds | null {
  let left = size;
  let right = -1;
  let top = size;
  let bottom = -1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (gray[y * size + x] > 0) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  if (right < 0) {
    return null;
  }
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

function scaleToDigitBox(
  gray: Float32Array,
  size: number,
  bounds: InkBounds
): Bitmap {
  const scale = DIGIT_BOX_SIZE / Math.max(bounds.width, bounds.height);
  const width = Math.max(1, Math.round(bounds.width * scale));
  const height = Math.max(1, Math.round(bounds.height * scale));
  const columns = sourceShares(bounds.left, bounds.width, width);
  const rows = sourceShares(bounds.top, bounds.height, height);

  const pixels = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let area = 0;
      for (const row of rows[y]) {
        for (const column of columns[x]) {
          const weight = row.weight * column.weight;
          sum += gray[row.source * size + column.source] * weight;
          area += weight;
        }
      }
      pixels[y * width + x] = sum / area;
    }
  }
  return { pixels, width, height };
}

/**
 * Splits `length` source pixels starting at `start` evenly over `targetLength`
 * target pixels and lists, for each target pixel, the source pixels it
 * covers with the covered fraction of each.
 */
function sourceShares(
  start: number,
  length: number,
  targetLength: number
): SourceShare[][] {
  const sourcePerTarget = length / targetLength;
  return Array.from({ length: targetLength }, (_, target) => {
    const from = target * sourcePerTarget;
    const to = from + sourcePerTarget;
    const shares: SourceShare[] = [];
    // Float rounding can push `to` a hair past `length`; never read beyond it.
    const end = Math.min(Math.ceil(to), length);
    for (let source = Math.floor(from); source < end; source++) {
      const weight = Math.min(to, source + 1) - Math.max(from, source);
      if (weight > 0) {
        shares.push({ source: start + source, weight });
      }
    }
    return shares;
  });
}

function centreByMass(digit: Bitmap): Float32Array {
  const { pixels, width, height } = digit;
  let mass = 0;
  let massX = 0;
  let massY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = pixels[y * width + x];
      mass += value;
      massX += value * x;
      massY += value * y;
    }
  }
  const imageCentre = (MNIST_SIZE - 1) / 2;
  const offsetX = placement(imageCentre - massX / mass, width);
  const offsetY = placement(imageCentre - massY / mass, height);

  const image = new Float32Array(MNIST_PIXELS);
  for (let y = 0; y < height; y++) {
    image.set(
      pixels.subarray(y * width, (y + 1) * width),
      (y + offsetY) * MNIST_SIZE + offsetX
    );
  }
  return image;
}

/** Rounds an offset to whole pixels and keeps the digit inside the image. */
function placement(offset: number, extent: number): number {
  return Math.min(Math.max(Math.round(offset), 0), MNIST_SIZE - extent);
}
