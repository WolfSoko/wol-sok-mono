import { CAMERA_VIEWS, cameraFloats } from './camera';
import { heatmapColor } from './heatmap';
import { NO_HIT, PixelHit } from './hits';
import { MeshBuilder } from './scene/mesh-builder';
import { Vec3 } from './scene/vec3';
import { Look, shadePixel } from './shade';

const mesh = new MeshBuilder();
mesh.triangle(
  [
    [-9, 0, -9],
    [0, 0, 9],
    [9, 0, -9],
  ],
  2
);
const scene = {
  mesh: mesh.build(),
  slots: new Uint32Array([0]),
  labels: new Uint32Array([7]),
};
const camera = cameraFloats(CAMERA_VIEWS[0].camera, 1);
camera.set([0, 2, 0]);
const down: Vec3 = [0, -1, 0];
const hit: PixelHit = {
  distance: 2,
  slot: 0,
  steps: 40,
  tests: 10,
  lit: true,
  shadowSteps: 24,
};
const look = (layer: Look['layer'], blend = 1): Look => ({
  layer,
  blend,
  maxSteps: 160,
  maxTests: 20,
  maxAllSteps: 400,
  full: false,
});
const shade = (pixel: PixelHit, how: Look) =>
  shadePixel(pixel, camera, down, scene, how);
const rounded = (color: Vec3) => color.map((part) => part.toFixed(6));
const sum = (color: Vec3) => color[0] + color[1] + color[2];

describe('shadePixel', () => {
  it('is darker in the shadow', () => {
    expect(sum(shade({ ...hit, lit: false }, look('final')))).toBeLessThan(
      sum(shade(hit, look('final')))
    );
  });

  it('shows the counters on the heatmap, also where the ray hit nothing', () => {
    const miss = { ...hit, distance: null, slot: NO_HIT };
    for (const pixel of [hit, miss]) {
      expect(rounded(shade(pixel, look('steps')))).toEqual(
        rounded(heatmapColor(40 / 160))
      );
      expect(rounded(shade(pixel, look('tests')))).toEqual(
        rounded(heatmapColor(10 / 20))
      );
      // with the steps of the shadow ray
      expect(rounded(shade(pixel, look('allSteps')))).toEqual(
        rounded(heatmapColor(64 / 400))
      );
    }
  });

  it('shows the side of the surface that faces the viewer', () => {
    const [x, y, z] = shade(hit, look('normals'));
    expect([x, y, z].map((part) => Math.round(part * 10))).toEqual([5, 10, 5]);
  });

  it('blends from the final image to the layer', () => {
    expect(shade(hit, look('depth', 0))).toEqual(shade(hit, look('final')));
  });
});
