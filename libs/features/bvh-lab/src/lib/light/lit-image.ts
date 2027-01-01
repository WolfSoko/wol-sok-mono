import { Vec3 } from '../scene/vec3';
import { SUM_FLOATS } from './light';

/** What the full light costs, on average over pixels and passes. */
export interface LightStats {
  /** the rays of a pixel: ahead, mirrored, bent and to the lights */
  readonly raysPerPixel: number;
  readonly stepsPerPixel: number;
  /** null where the GPU has no clock to ask */
  readonly raysPerSecond: number | null;
}

/** The average of a pixel's samples. */
export interface LightSample {
  /** linear, before it is fitted to the screen */
  readonly color: Vec3;
  readonly steps: number;
}

/** Passes of the full light, added up. */
export class LitImage {
  /** what all samples so far took, null where nobody knows */
  public traceMs: number | null = 0;

  public constructor(
    public readonly width: number,
    public readonly height: number,
    public readonly sums: Float32Array<ArrayBuffer> = new Float32Array(
      width * height * SUM_FLOATS
    )
  ) {}

  public addRows(firstRow: number, rows: Float32Array): void {
    const start = firstRow * this.width * SUM_FLOATS;
    for (let index = 0; index < rows.length; index++) {
      this.sums[start + index] += rows[index];
    }
  }

  /** Null before the first sample. */
  public at(pixel: number): LightSample | null {
    const at = pixel * SUM_FLOATS;
    const [red, green, blue, steps, , samples] = this.sums.subarray(
      at,
      at + SUM_FLOATS
    );
    return samples === 0
      ? null
      : {
          color: [red / samples, green / samples, blue / samples],
          steps: steps / samples,
        };
  }

  public stats(): LightStats {
    const { traceMs } = this;
    const pixels = this.width * this.height;
    let steps = 0;
    let rays = 0;
    let allRays = 0;
    for (let at = 0; at < this.sums.length; at += SUM_FLOATS) {
      // an interrupted pass leaves some pixels with a sample more than others:
      // each counts once all the same
      const samples = Math.max(1, this.sums[at + 5]);
      steps += this.sums[at + 3] / samples;
      rays += this.sums[at + 4] / samples;
      allRays += this.sums[at + 4];
    }
    return {
      raysPerPixel: rays / pixels,
      stepsPerPixel: steps / pixels,
      raysPerSecond: traceMs ? (allRays / traceMs) * 1000 : null,
    };
  }
}
