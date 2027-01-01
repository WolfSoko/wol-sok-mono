import { CAMERA_VIEWS, cameraFloats } from './camera';
import { CpuRenderer, paint } from './cpu-renderer';
import { heatmapColor } from './heatmap';
import { HIT_WORDS, HitImage, NO_HIT } from './hits';
import { LitImage } from './light/lit-image';
import { MeshBuilder } from './scene/mesh-builder';
import { BvhTree } from './wasm/tinybvh';
import { WorkerClient } from './worker/worker-client';

const MAX_STEPS = 10;
const look = {
  layer: 'steps',
  blend: 1,
  maxSteps: MAX_STEPS,
  maxTests: 1,
  maxAllSteps: 1,
  full: false,
} as const;
const scene = {
  mesh: new MeshBuilder().build(),
  slots: new Uint32Array(),
  labels: new Uint32Array(),
};
const camera = cameraFloats(CAMERA_VIEWS[0].camera, 1);

/** an image that hit nothing, with these steps per pixel */
function imageOf(width: number, height: number, steps: number[]): HitImage {
  const image = new HitImage(width, height);
  steps.forEach((count, pixel) => {
    image.words[pixel * HIT_WORDS + 1] = NO_HIT;
    image.words[pixel * HIT_WORDS + 2] = count;
  });
  return image;
}

const red = (steps: number) =>
  Math.round(heatmapColor(steps / MAX_STEPS)[0] * 255);

function painted(
  image: HitImage,
  from: number,
  to: number,
  size: { width: number; height: number }
): number[] {
  const out = new Uint8ClampedArray((to - from) * size.height * 4);
  paint(out, image, camera, scene, look, { from, to, ...size });
  return Array.from(out).filter((_, index) => index % 4 === 0);
}

describe('paint', () => {
  it('paints only the columns it is asked for', () => {
    const image = imageOf(3, 2, [1, 2, 3, 4, 5, 6]);
    expect(painted(image, 1, 3, { width: 3, height: 2 })).toEqual(
      [2, 3, 5, 6].map(red)
    );
  });

  it('stretches a smaller image over the canvas', () => {
    const image = imageOf(2, 1, [3, 9]);
    expect(painted(image, 0, 4, { width: 4, height: 2 })).toEqual(
      [3, 3, 9, 9, 3, 3, 9, 9].map(red)
    );
  });

  it('shows the full light where it has samples, whatever its size', () => {
    const image = imageOf(4, 1, [1, 1, 1, 1]);
    const lit = new LitImage(2, 1);
    // one sample of white light on the left, none yet on the right
    lit.sums.set([9, 9, 9, 50, 2, 1]);
    const out = new Uint8ClampedArray(4 * 4);
    const size = { from: 0, to: 4, width: 4, height: 1 };
    paint(out, image, camera, scene, { ...look, blend: 0 }, { ...size, lit });
    expect([out[0], out[4]]).toEqual([255, 255]);
    expect(out[8]).toBeLessThan(250);

    const heat = { ...look, layer: 'allSteps', maxAllSteps: 100 } as const;
    paint(out, image, camera, scene, heat, { ...size, lit });
    const [half, tiny] = [0.5, 0.01].map((share) =>
      Math.round(heatmapColor(share)[0] * 255)
    );
    expect([out[0], out[4], out[8]]).toEqual([half, half, tiny]);
  });
});

describe('CpuRenderer', () => {
  it('counts the same rays per second however many passes there are', async () => {
    const pass = new Float32Array([1, 1, 1, 20, 3, 1]);
    const worker = {
      run: (
        _task: unknown,
        rows: (first: number, rows: ArrayBuffer) => void
      ) => {
        rows(0, pass.slice().buffer);
        return { result: Promise.resolve(10), cancel: () => undefined };
      },
    } as unknown as WorkerClient;
    const canvas = { getContext: () => ({}) } as unknown as HTMLCanvasElement;
    const renderer = new CpuRenderer(canvas, worker);
    await renderer.setTree('a', { slots: new Uint32Array() } as BvhTree);
    const light = (first: boolean) =>
      renderer.light('a', {
        width: 1,
        height: 1,
        camera,
        light: new Float32Array(),
        first,
        readBack: true,
        cancelled: () => false,
      });
    const one = await light(true);
    await light(false);
    const three = await light(false);
    expect(one?.stats?.raysPerSecond).toBe(300);
    expect(three?.stats).toEqual(one?.stats);
  });
});
