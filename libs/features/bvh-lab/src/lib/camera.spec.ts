import {
  CAMERA_VIEWS,
  cameraFloats,
  eyeOf,
  orbit,
  pixelDirection,
  zoom,
} from './camera';
import { dot, normalize, sub } from './scene/vec3';

const { camera } = CAMERA_VIEWS[0];

describe('orbit camera', () => {
  it('stays above the floor and below the zenith', () => {
    expect(orbit(camera, 0, 10).pitch).toBeLessThan(Math.PI / 2);
    expect(eyeOf(orbit(zoom(camera, 100), 0, -10))[1]).toBeGreaterThan(0);
  });

  it('comes closer, but not into the target', () => {
    expect(zoom(camera, 0.5).distance).toBeCloseTo(camera.distance / 2);
    expect(zoom(camera, 0).distance).toBeGreaterThan(0);
  });

  it('does not jump back when it comes closer from very near', () => {
    const near = { ...camera, distance: 0.5 };
    expect(zoom(near, 0.9).distance).toBe(0.5);
    expect(zoom(near, 1.5).distance).toBeCloseTo(0.75);
  });

  it('looks at its target through the middle of the image', () => {
    const middle = pixelDirection(cameraFloats(camera, 2), 49.5, 24.5, 100, 50);
    const wanted = normalize(sub(camera.target, eyeOf(camera)));
    expect(dot(middle, wanted)).toBeCloseTo(1, 5);
  });

  it('puts the first pixel at the top left', () => {
    const floats = cameraFloats({ ...camera, yaw: 0, pitch: 0 }, 1);
    const corner = pixelDirection(floats, 0, 0, 100, 100);
    expect(corner[0]).toBeLessThan(0);
    expect(corner[1]).toBeGreaterThan(0);
  });
});
