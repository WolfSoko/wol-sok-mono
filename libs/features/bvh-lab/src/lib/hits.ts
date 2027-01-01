/**
 * What a ray found, 4 words per pixel, laid out the same by the CPU tracer
 * (`Hit` in native/tinybvh.cpp) and the shader: the distance (a float), the
 * hit's slot in the leaves' triangle list, both counters in one word, and in
 * the last whether the sun reaches the point, with the shadow ray's steps above
 * that bit.
 */
export const HIT_WORDS = 4;
export const HIT_BYTES = HIT_WORDS * 4;
export const NO_HIT = 0xffffffff;

const COUNTER_BITS = 16;
const COUNTER_MASK = 0xffff;

export interface PixelHit {
  /** null where the ray left the scene */
  readonly distance: number | null;
  readonly slot: number;
  readonly steps: number;
  readonly tests: number;
  readonly lit: boolean;
  /** what it took to find that out */
  readonly shadowSteps: number;
}

export interface FrameStats {
  readonly averageSteps: number;
  readonly highestSteps: number;
  readonly averageTests: number;
  readonly highestTests: number;
  /** per pixel, with those of the shadow ray */
  readonly averageAllSteps: number;
  readonly raysPerPixel: number;
  /** the primary rays and the shadow rays of the pixels that hit something */
  readonly rays: number;
}

/** A traced image on the CPU side. */
export class HitImage {
  private readonly floats: Float32Array;

  public constructor(
    public readonly width: number,
    public readonly height: number,
    public readonly words: Uint32Array<ArrayBuffer> = new Uint32Array(
      width * height * HIT_WORDS
    )
  ) {
    this.floats = new Float32Array(
      words.buffer,
      words.byteOffset,
      words.length
    );
  }

  public at(pixel: number): PixelHit {
    const word = pixel * HIT_WORDS;
    const slot = this.words[word + 1];
    const counters = this.words[word + 2];
    return {
      distance: slot === NO_HIT ? null : this.floats[word],
      slot,
      steps: counters & COUNTER_MASK,
      tests: counters >>> COUNTER_BITS,
      lit: (this.words[word + 3] & 1) === 1,
      shadowSteps: this.words[word + 3] >>> 1,
    };
  }

  /** How far away the hit is, Infinity where the ray left the scene. */
  public distanceAt(pixel: number): number {
    const word = pixel * HIT_WORDS;
    return this.words[word + 1] === NO_HIT ? Infinity : this.floats[word];
  }

  public setRows(firstRow: number, rows: Uint32Array): void {
    this.words.set(rows, firstRow * this.width * HIT_WORDS);
  }

  public stats(): FrameStats {
    const pixels = this.width * this.height;
    let steps = 0;
    let tests = 0;
    let highestSteps = 0;
    let highestTests = 0;
    let shadowRays = 0;
    let shadowSteps = 0;
    for (let word = 0; word < pixels * HIT_WORDS; word += HIT_WORDS) {
      const counters = this.words[word + 2];
      const pixelSteps = counters & COUNTER_MASK;
      const pixelTests = counters >>> COUNTER_BITS;
      steps += pixelSteps;
      tests += pixelTests;
      highestSteps = Math.max(highestSteps, pixelSteps);
      highestTests = Math.max(highestTests, pixelTests);
      shadowRays += this.words[word + 1] === NO_HIT ? 0 : 1;
      shadowSteps += this.words[word + 3] >>> 1;
    }
    return {
      averageSteps: steps / pixels,
      highestSteps,
      averageTests: tests / pixels,
      highestTests,
      averageAllSteps: (steps + shadowSteps) / pixels,
      raysPerPixel: 1 + shadowRays / pixels,
      rays: pixels + shadowRays,
    };
  }
}
