import { CAMERA_VIEWS, cameraFloats, eyeOf, OrbitCamera } from '../camera';
import { HitImage } from '../hits';
import { FrameSize } from '../renderer';
import { buildTempleScene } from '../scene/temple-scene';
import { Vec3 } from '../scene/vec3';
import { loadTinyBvh } from '../testing/load-tinybvh';
import {
  aimAtBox,
  aimAtRay,
  lookFromTheSide,
  outOfTheWall,
  pointOn,
  projectLine,
  projectPoint,
  Ray,
  rayOf,
} from './ray-view';
import { Box } from './ray-walk';

const SHAPES = [
  { shape: 'a phone', width: 45, height: 80 },
  { shape: 'a desktop', width: 96, height: 54 },
  { shape: 'a very wide picture', width: 128, height: 36 },
];
/** pixels across and down between the rays that are tried */
const EVERY = 9;
/** more of the picture than this must not be something right before the eye */
const MOST_IN_THE_WAY = 0.5;

const inPicture = (camera: Float32Array, point: Vec3): boolean => {
  const place = projectPoint(camera, point);
  return (
    place !== null && place.x > 0 && place.x < 1 && place.y > 0 && place.y < 1
  );
};

describe('the camera beside a ray', () => {
  const ready = loadTinyBvh().then((bvh) => {
    bvh.load(buildTempleScene({ size: 'small', harp: true }));
    bvh.build('a', { builder: 'sbvh', width: 2, leafLimit: 4 });
    return (camera: Float32Array<ArrayBuffer>, size: FrameSize) =>
      new HitImage(
        size.width,
        size.height,
        bvh.trace('a', camera, size, 0, size.height)
      );
  });

  it.each(
    CAMERA_VIEWS.flatMap((view) =>
      SHAPES.map((shape) => ({ ...view, ...shape }))
    )
  )(
    'shows start and end, and is never inside anything: $label on $shape',
    async ({ camera, width, height }) => {
      const trace = await ready;
      const aspect = width / height;
      const floats = cameraFloats(camera, aspect);
      const image = trace(floats, { width, height });
      const bad: string[] = [];
      for (let y = 4; y < height; y += EVERY) {
        for (let x = 4; x < width; x += EVERY) {
          const pick = { camera: floats, width, height, x, y };
          const ray = rayOf(pick, image.at(y * width + x).distance);
          const aim = aimAtRay(ray, aspect);
          const side = lookFromTheSide(aim, null, aspect, trace);
          const seen = cameraFloats(side, aspect);
          const both =
            inPicture(seen, ray.origin) &&
            inPicture(seen, pointOn(ray, ray.length));
          const picture = trace(seen, { width: 32, height: 24 });
          let close = 0;
          for (let pixel = 0; pixel < 32 * 24; pixel++) {
            const { distance } = picture.at(pixel);
            close +=
              distance !== null && distance < side.distance * 0.35 ? 1 : 0;
          }
          if (!both || close / (32 * 24) > MOST_IN_THE_WAY) {
            bad.push(`${x}/${y} both ${both} close ${close}`);
          }
        }
      }
      expect(bad).toEqual([]);
    }
  );

  /** the share of a small picture that is right before the camera */
  const closeShare = (
    trace: (camera: Float32Array<ArrayBuffer>, size: FrameSize) => HitImage,
    camera: OrbitCamera,
    reach = 0.06
  ): number => {
    const size = { width: 24, height: 16 };
    const picture = trace(cameraFloats(camera, 1.5), size);
    let close = 0;
    for (let pixel = 0; pixel < 24 * 16; pixel++) {
      const { distance } = picture.at(pixel);
      close += distance !== null && distance < reach ? 1 : 0;
    }
    return close / (24 * 16);
  };

  it.each(CAMERA_VIEWS)(
    'comes close to the last boxes, and out of every wall it is turned into: $label',
    async ({ camera }) => {
      const trace = await ready;
      const size = { width: 96, height: 54 };
      const floats = cameraFloats(camera, 16 / 9);
      const image = trace(floats, size);
      const bad: string[] = [];
      let inWall = 0;
      for (let y = 5; y < size.height; y += 11) {
        for (let x = 5; x < size.width; x += 11) {
          const { distance } = image.at(y * size.width + x);
          const ray = rayOf({ camera: floats, ...size, x, y }, distance);
          const end = pointOn(ray, ray.length);
          const around = (reach: number): Box => ({
            low: [end[0] - reach, end[1] - reach, end[2] - reach],
            high: [end[0] + reach, end[1] + reach, end[2] + reach],
          });
          for (const reach of [0.05, 0.4]) {
            const aim = aimAtBox(ray, around(reach), 16 / 9);
            const near = lookFromTheSide(aim, null, 16 / 9, trace);
            if (closeShare(trace, near) > 0.5) {
              bad.push(`close to ${x}/${y}`);
            }
            for (let turn = 0.6; turn < 2 * Math.PI; turn += 0.6) {
              const turned = { ...near, yaw: near.yaw + turn };
              inWall += closeShare(trace, turned) > 0.9 ? 1 : 0;
              const out = outOfTheWall(ray, turned, trace) ?? turned;
              if (closeShare(trace, out) > 0.9) {
                bad.push(`turned ${turn.toFixed(1)} at ${x}/${y}`);
              }
            }
          }
        }
      }
      expect(bad).toEqual([]);
      // the walls are really there, or this would show nothing
      expect(inWall).toBeGreaterThan(0);
    }
  );

  it.each(CAMERA_VIEWS)(
    'leaves free views alone, even with something before the ray: $label',
    async ({ camera }) => {
      const trace = await ready;
      const size = { width: 96, height: 54 };
      const floats = cameraFloats(camera, 16 / 9);
      const image = trace(floats, size);
      let free = 0;
      let moved = 0;
      for (let y = 5; y < size.height; y += 11) {
        for (let x = 5; x < size.width; x += 11) {
          const { distance } = image.at(y * size.width + x);
          const ray = rayOf({ camera: floats, ...size, x, y }, distance);
          const aside = lookFromTheSide(
            aimAtRay(ray, 16 / 9),
            null,
            16 / 9,
            trace
          );
          const views = CAMERA_VIEWS.map((view) => view.camera);
          for (let turn = 0.6; turn < 2 * Math.PI; turn += 0.6) {
            views.push({ ...aside, yaw: aside.yaw + turn });
          }
          for (const view of views) {
            if (closeShare(trace, view, 1) < 0.5) {
              free++;
              moved += outOfTheWall(ray, view, trace) ? 1 : 0;
            }
          }
        }
      }
      expect(free).toBeGreaterThan(200);
      expect(moved).toBe(0);
    }
  );

  it('leaves a camera alone that stands free', async () => {
    const trace = await ready;
    const ray: Ray = {
      origin: [0, 2, 6],
      direction: [0, 0, -1],
      length: 6,
      hits: true,
    };
    const free = lookFromTheSide(aimAtRay(ray, 1.8), null, 1.8, trace);
    expect(outOfTheWall(ray, free, trace)).toBeNull();
  });

  it('keeps its angles while nothing is in the way', async () => {
    const trace = await ready;
    const ray: Ray = {
      origin: [0, 2, 6],
      direction: [0, 0, -1],
      length: 6,
      hits: true,
    };
    const first = lookFromTheSide(aimAtRay(ray, 1.8), null, 1.8, trace);
    const box = { low: [-0.5, 1.5, 2] as Vec3, high: [0.5, 2.5, 3] as Vec3 };
    const next = lookFromTheSide(aimAtBox(ray, box, 1.8), first, 1.8, trace);
    expect(next.yaw).toBe(first.yaw);
    expect(next.pitch).toBe(first.pitch);
    expect(next.distance).toBeLessThan(first.distance);
  });
});

describe('aimAtBox', () => {
  const ray: Ray = {
    origin: [0, 0, 0],
    direction: [0, 0, -1],
    length: 10,
    hits: true,
  };

  it('looks at the ray beside a small box', () => {
    const aim = aimAtBox(ray, { low: [0, 0, -5], high: [1, 1, -4] }, 1);
    expect(aim.target).toEqual([0, 0, -4.5]);
  });

  it('never looks from further away than at the whole ray', () => {
    const everything = { low: [-50, -50, -50], high: [50, 50, 50] } as const;
    expect(aimAtBox(ray, everything, 1)).toEqual(aimAtRay(ray, 1));
  });

  it('stays on the ray for a box beyond its end', () => {
    const aim = aimAtBox(ray, { low: [0, 0, -30], high: [1, 1, -29] }, 1);
    expect(aim.target).toEqual([0, 0, -10]);
  });
});

describe('projecting', () => {
  const view = CAMERA_VIEWS[0].camera;
  const camera = cameraFloats(view, 2);

  it('puts what the camera looks at in the middle', () => {
    const place = projectPoint(camera, view.target);
    expect(place?.x).toBeCloseTo(0.5, 4);
    expect(place?.y).toBeCloseTo(0.5, 4);
  });

  it('cuts a line that passes the camera, and drops one behind it', () => {
    const eye = eyeOf(view);
    const behind: Vec3 = [
      2 * eye[0] - view.target[0] + 0.3,
      2 * eye[1] - view.target[1],
      2 * eye[2] - view.target[2],
    ];
    expect(projectPoint(camera, behind)).toBeNull();
    const line = projectLine(camera, view.target, behind);
    expect(line?.every(({ x, y }) => Number.isFinite(x + y))).toBe(true);
    expect(projectLine(camera, behind, behind)).toBeNull();
  });
});
