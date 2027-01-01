import { add, cross, normalize, scale, sub, Vec3 } from './scene/vec3';

/** A camera on a sphere around the point it looks at. */
export interface OrbitCamera {
  readonly target: Vec3;
  /** angle around the vertical axis, in radians; 0 looks along -z */
  readonly yaw: number;
  /** angle above the horizon, in radians */
  readonly pitch: number;
  readonly distance: number;
}

export interface CameraView {
  readonly id: string;
  readonly label: string;
  readonly camera: OrbitCamera;
}

export const CAMERA_VIEWS: readonly CameraView[] = [
  {
    id: 'knot',
    label: 'Knot',
    camera: { target: [-0.1, 2.7, -3.1], yaw: 0.32, pitch: -0.13, distance: 7 },
  },
  {
    id: 'aisle',
    label: 'Colonnade',
    camera: { target: [2.6, 2.7, -6], yaw: -0.4, pitch: -0.06, distance: 13.6 },
  },
  {
    id: 'above',
    label: 'From above',
    camera: { target: [0, 1.5, -3], yaw: 0.7, pitch: 0.95, distance: 14 },
  },
];

const PITCH_LIMIT = { min: -0.25, max: 1.45 };
const DISTANCE_LIMIT = { min: 1.2, max: 40 };
/** The camera never goes below the floor tiles. */
const LOWEST_EYE = 0.25;
/** Tangent of half the vertical field of view (about 62 degrees). */
const HALF_VIEW = 0.6;

/** Towards the sun. */
export const LIGHT_DIRECTION: Vec3 = normalize([0.45, 0.75, 0.48]);

/** Floats `lab_trace` and the shaders take: eye, forward, right, up, light. */
export const CAMERA_FLOATS = 15;

const clamp = (value: number, { min, max }: { min: number; max: number }) =>
  Math.min(max, Math.max(min, value));

export function orbit(
  camera: OrbitCamera,
  yaw: number,
  pitch: number
): OrbitCamera {
  return {
    ...camera,
    yaw: camera.yaw + yaw,
    pitch: clamp(camera.pitch + pitch, PITCH_LIMIT),
  };
}

/** `factor` below 1 comes closer. */
export function zoom(camera: OrbitCamera, factor: number): OrbitCamera {
  // beside a ray it may stand closer already: coming closer must not jump back
  const min = Math.min(DISTANCE_LIMIT.min, camera.distance);
  return {
    ...camera,
    distance: clamp(camera.distance * factor, { ...DISTANCE_LIMIT, min }),
  };
}

export function eyeOf(camera: OrbitCamera): Vec3 {
  const flat = Math.cos(camera.pitch) * camera.distance;
  const eye = add(camera.target, [
    Math.sin(camera.yaw) * flat,
    Math.sin(camera.pitch) * camera.distance,
    Math.cos(camera.yaw) * flat,
  ]);
  return [eye[0], Math.max(LOWEST_EYE, eye[1]), eye[2]];
}

/** The camera as both tracers take it, for an image of that aspect ratio. */
export function cameraFloats(
  camera: OrbitCamera,
  aspect: number
): Float32Array<ArrayBuffer> {
  const eye = eyeOf(camera);
  const forward = normalize(sub(camera.target, eye));
  const right = normalize(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  return new Float32Array([
    ...eye,
    ...forward,
    ...scale(right, HALF_VIEW * aspect),
    ...scale(up, HALF_VIEW),
    ...LIGHT_DIRECTION,
  ]);
}

/** The ray through the middle of a pixel, as both tracers build it. */
export function pixelDirection(
  camera: Float32Array,
  x: number,
  y: number,
  width: number,
  height: number
): Vec3 {
  const sx = ((x + 0.5) / width) * 2 - 1;
  const sy = 1 - ((y + 0.5) / height) * 2;
  const part = (offset: number) =>
    camera[3 + offset] + sx * camera[6 + offset] + sy * camera[9 + offset];
  return normalize([part(0), part(1), part(2)]);
}
