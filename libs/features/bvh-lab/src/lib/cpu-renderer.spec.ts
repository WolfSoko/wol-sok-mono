import { CAMERA_VIEWS, cameraFloats } from './camera';
import { paint } from './cpu-renderer';
import { heatmapColor } from './heatmap';
import { HIT_WORDS, HitImage, NO_HIT } from './hits';
import { MeshBuilder } from './scene/mesh-builder';

const MAX_STEPS = 10;
const look = {
  layer: 'steps',
  blend: 1,
  maxSteps: MAX_STEPS,
  maxTests: 1,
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
});
