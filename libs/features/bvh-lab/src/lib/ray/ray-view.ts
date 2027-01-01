import { cameraFloats, eyeOf, OrbitCamera, pixelDirection } from '../camera';
import { HitImage } from '../hits';
import { FrameSize } from '../renderer';
import { add, dot, length, normalize, scale, sub, Vec3 } from '../scene/vec3';
import { Box, RayPick } from './ray-walk';

/** A ray in the scene, as long as it is worth looking at. */
export interface Ray {
  readonly origin: Vec3;
  readonly direction: Vec3;
  /** to the hit, or as far as a ray without one is drawn */
  readonly length: number;
  readonly hits: boolean;
}

/** How far a ray that hits nothing is drawn. */
const ENDLESS_LENGTH = 14;

export function rayOf(pick: RayPick, distance: number | null): Ray {
  const { camera, x, y, width, height } = pick;
  return {
    origin: [camera[0], camera[1], camera[2]],
    direction: pixelDirection(camera, x, y, width, height),
    length: distance ?? ENDLESS_LENGTH,
    hits: distance !== null,
  };
}

export const pointOn = (ray: Ray, distance: number): Vec3 =>
  add(ray.origin, scale(ray.direction, distance));

/** What the camera should show: a stretch of the ray, and how much around it. */
export interface Aim {
  readonly ray: Ray;
  readonly target: Vec3;
  readonly distance: number;
}

/** Tangent of half the view, see camera.ts. */
const HALF_VIEW = 0.6;
/** The whole ray fills this share of the picture's narrower side. */
const RAY_SHARE = 0.7;
const NEAREST = 0.5;

const distanceFor = (extent: number, aspect: number): number =>
  extent / 2 / (HALF_VIEW * Math.min(1, aspect) * RAY_SHARE);

/** All of the ray, from start to hit. */
export const aimAtRay = (ray: Ray, aspect: number): Aim => ({
  ray,
  target: pointOn(ray, ray.length / 2),
  distance: Math.max(NEAREST * 2, distanceFor(ray.length, aspect)),
});

/** The part of the ray beside `box`, never further away than the whole ray. */
export function aimAtBox(ray: Ray, box: Box, aspect: number): Aim {
  const whole = aimAtRay(ray, aspect);
  const middle = scale(add(box.low, box.high), 0.5);
  const along = dot(sub(middle, ray.origin), ray.direction);
  const distance = distanceFor(length(sub(box.high, box.low)), aspect);
  return distance >= whole.distance
    ? whole
    : {
        ray,
        target: pointOn(ray, Math.min(ray.length, Math.max(0, along))),
        distance: Math.max(NEAREST, distance),
      };
}

/** Angles to the side of the ray, the one first tried first. */
const TURNS = [1.15, -1.15, 1.57, -1.57, 0.8, -0.8, 2, -2];
const PITCHES = [0.3, 0.6, 1, 0.1];
/** What lies nearer than this share of the way to the target is in the way. */
const IN_THE_WAY = 0.6;
/** A view this good is taken, and the current one is kept. */
const GOOD_ENOUGH = 0.25;
/** Points of the ray that are looked for in the picture. */
const SAMPLES = 9;
/** A point counts as seen when the surface there is at most this much nearer. */
const SEEN = 0.97;

/** A small picture is enough to judge a view. */
export const judgedSize = (aspect: number): FrameSize => ({
  width: Math.max(8, Math.round(24 * Math.min(2, aspect))),
  height: 24,
});

/**
 * The camera that looks at `aim` from the side with the least in its way, so
 * that it never ends up inside a column. Keeps the angles of `current` as
 * long as they will do. `trace` gives the picture a camera would see.
 */
export function lookFromTheSide(
  aim: Aim,
  current: OrbitCamera | null,
  aspect: number,
  trace: (camera: Float32Array<ArrayBuffer>, size: FrameSize) => HitImage
): OrbitCamera {
  const { target, distance, ray } = aim;
  const across = Math.atan2(-ray.direction[0], -ray.direction[2]);
  const angles = [
    ...(current ? [{ yaw: current.yaw, pitch: current.pitch }] : []),
    ...PITCHES.flatMap((pitch) =>
      TURNS.map((turn) => ({ yaw: across + turn, pitch }))
    ),
  ];
  let best: OrbitCamera | null = null;
  let least = Infinity;
  for (const { yaw, pitch } of angles) {
    const camera = { target, distance, yaw, pitch };
    const obstructed = obstruction(aim, camera, aspect, trace);
    if (obstructed < least) {
      least = obstructed;
      best = camera;
    }
    if (least < GOOD_ENOUGH) {
      break;
    }
  }
  return (
    best ?? { target, distance, yaw: across + TURNS[0], pitch: PITCHES[0] }
  );
}

/** 0 for a free view, up to 2: the share in the way and the ray's hidden share. */
function obstruction(
  { ray, distance }: Aim,
  camera: OrbitCamera,
  aspect: number,
  trace: (camera: Float32Array<ArrayBuffer>, size: FrameSize) => HitImage
): number {
  const size = judgedSize(aspect);
  const floats = cameraFloats(camera, aspect);
  const image = trace(floats, size);
  const pixels = size.width * size.height;
  let inTheWay = 0;
  for (let pixel = 0; pixel < pixels; pixel++) {
    const found = image.at(pixel).distance;
    inTheWay += found !== null && found < distance * IN_THE_WAY ? 1 : 0;
  }
  let hidden = 0;
  let inPicture = 0;
  const eye = eyeOf(camera);
  for (let sample = 0; sample < SAMPLES; sample++) {
    // not quite to the end, where the surface that was hit begins
    const point = pointOn(ray, (ray.length * (sample + 0.5)) / SAMPLES);
    const place = projectPoint(floats, point);
    if (!place || place.x < 0 || place.x >= 1 || place.y < 0 || place.y >= 1) {
      continue;
    }
    inPicture++;
    const pixel =
      Math.floor(place.y * size.height) * size.width +
      Math.floor(place.x * size.width);
    const found = image.at(pixel).distance;
    hidden += found !== null && found < length(sub(point, eye)) * SEEN ? 1 : 0;
  }
  return inTheWay / pixels + (inPicture === 0 ? 1 : hidden / inPicture);
}

/** How far before the hit the points are that the camera may look at. */
const BEFORE_THE_HIT = [0.1, 0.4, 1, 2, 4];
/** What a camera should have around it, if there is that much. */
const ROOM = 0.8;
/** Nearer than this a surface is only a blur of one colour. */
const TOO_CLOSE = 0.12;
/** With more of that in the picture the camera has to go elsewhere. */
const CROWDED = 0.5;
/** Inside a column everything is nearer than this, in nearly all the picture. */
const ENCLOSING = 1;
const ENCLOSED = 0.8;
/** The camera keeps this share of the way to what is behind it. */
const OFF_THE_WALL = 0.85;

/**
 * A camera turned by hand may end up inside something. All of the ray before
 * its hit is open space, so a camera that sees a point of it is outside. This
 * one keeps its angles and looks for a point with a free way to the camera
 * and a picture that is not all wall. Null when it can stay.
 */
export function outOfTheWall(
  ray: Ray,
  camera: OrbitCamera,
  trace: (camera: Float32Array<ArrayBuffer>, size: FrameSize) => HitImage
): OrbitCamera | null {
  const blurred = nearShare(camera, TOO_CLOSE, trace) >= CROWDED;
  // one string before the ray is no wall: all around it must be close, too
  const enclosed =
    nearShare(camera, ENCLOSING, trace) >= ENCLOSED &&
    !seesTheRay(ray, camera, trace);
  if (!blurred && !enclosed) {
    return null;
  }
  const along = dot(sub(camera.target, ray.origin), ray.direction);
  const backwards = normalize(sub(eyeOf(camera), camera.target));
  let best = camera;
  let least = Infinity;
  for (const before of BEFORE_THE_HIT) {
    const target = pointOn(
      ray,
      Math.max(0, Math.min(along, ray.length - before))
    );
    const free = freeWay(target, backwards, trace) * OFF_THE_WALL;
    const distance = Math.min(Math.max(camera.distance, ROOM), free);
    const candidate = { ...camera, target, distance };
    const share = nearShare(candidate, TOO_CLOSE, trace);
    if (share < least) {
      least = share;
      best = candidate;
    }
    if (share < CROWDED && distance >= Math.min(ROOM, camera.distance)) {
      return candidate;
    }
  }
  return best;
}

/** Whether nothing is between the camera and what it looks at on the ray. */
function seesTheRay(
  ray: Ray,
  camera: OrbitCamera,
  trace: (camera: Float32Array<ArrayBuffer>, size: FrameSize) => HitImage
): boolean {
  const along = dot(sub(camera.target, ray.origin), ray.direction);
  const target = pointOn(
    ray,
    Math.max(0, Math.min(along, ray.length - BEFORE_THE_HIT[0]))
  );
  const way = sub(eyeOf(camera), target);
  return freeWay(target, normalize(way), trace) >= length(way);
}

/** The share of the picture that is nearer than `reach`. */
function nearShare(
  camera: OrbitCamera,
  reach: number,
  trace: (camera: Float32Array<ArrayBuffer>, size: FrameSize) => HitImage
): number {
  const size = { width: 16, height: 9 };
  const image = trace(cameraFloats(camera, size.width / size.height), size);
  const pixels = size.width * size.height;
  let close = 0;
  for (let pixel = 0; pixel < pixels; pixel++) {
    close += (image.at(pixel).distance ?? Infinity) < reach ? 1 : 0;
  }
  return close / pixels;
}

/** How far it is from a point to the next surface in that direction. */
function freeWay(
  from: Vec3,
  direction: Vec3,
  trace: (camera: Float32Array<ArrayBuffer>, size: FrameSize) => HitImage
): number {
  // one pixel without a width looks exactly that way
  const camera = new Float32Array([
    ...from,
    ...direction,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
  ]);
  return trace(camera, { width: 1, height: 1 }).at(0).distance ?? Infinity;
}

/** What lies nearer to the camera than this cannot be drawn. */
const NEAR = 0.02;

/** 0–1 from the top left of the picture. */
export interface Place {
  readonly x: number;
  readonly y: number;
}

const vectorAt = (camera: Float32Array, at: number): Vec3 => [
  camera[at],
  camera[at + 1],
  camera[at + 2],
];

/** Where a point of the scene appears, or null behind the camera. */
export function projectPoint(camera: Float32Array, point: Vec3): Place | null {
  const from = sub(point, vectorAt(camera, 0));
  const depth = dot(from, vectorAt(camera, 3));
  if (depth < NEAR) {
    return null;
  }
  const right = vectorAt(camera, 6);
  const up = vectorAt(camera, 9);
  return {
    x: (dot(from, right) / dot(right, right) / depth + 1) / 2,
    y: (1 - dot(from, up) / dot(up, up) / depth) / 2,
  };
}

/** The part of a line before the camera; null when all of it is behind. */
export function cutAtCamera(
  camera: Float32Array,
  from: Vec3,
  to: Vec3
): readonly [Vec3, Vec3] | null {
  const eye = vectorAt(camera, 0);
  const forward = vectorAt(camera, 3);
  const depthOf = (point: Vec3) => dot(sub(point, eye), forward);
  const [near, far] = [depthOf(from), depthOf(to)];
  if (near < NEAR && far < NEAR) {
    return null;
  }
  // a hair further than NEAR, so that rounding does not put it behind
  const cut = (inside: Vec3, outside: Vec3, a: number, b: number): Vec3 =>
    add(outside, scale(sub(inside, outside), (NEAR * 1.01 - b) / (a - b)));
  return [
    near < NEAR ? cut(to, from, far, near) : from,
    far < NEAR ? cut(from, to, near, far) : to,
  ];
}

/** A line of the scene, cut off at the camera; null when all is behind it. */
export function projectLine(
  camera: Float32Array,
  from: Vec3,
  to: Vec3
): readonly [Place, Place] | null {
  const line = cutAtCamera(camera, from, to);
  const a = line && projectPoint(camera, line[0]);
  const b = line && projectPoint(camera, line[1]);
  return a && b ? [a, b] : null;
}
