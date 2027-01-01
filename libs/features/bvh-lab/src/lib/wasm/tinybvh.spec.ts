import { BUILDER_IDS, LEAF_LIMITS } from '../builders';
import { CAMERA_VIEWS, cameraFloats, eyeOf, pixelDirection } from '../camera';
import { HitImage } from '../hits';
import { MeshBuilder } from '../scene/mesh-builder';
import { buildTempleScene } from '../scene/temple-scene';
import { loadTinyBvh } from '../testing/load-tinybvh';
import { NODE_BYTES, TinyBvh } from './tinybvh';

const LEAF_BIT = 0x80000000;
const SIZE = { width: 64, height: 36 };
/** TinyBVH's distance for a miss */
const FAR = 1e30;

interface Leaf {
  readonly first: number;
  readonly count: number;
}

/** Every leaf reachable from the root. */
function leavesOf(nodes: Uint32Array): Leaf[] {
  const leaves: Leaf[] = [];
  const open = [0];
  for (let index = open.pop(); index !== undefined; index = open.pop()) {
    const word = index * (NODE_BYTES / 4);
    for (const child of [nodes[word + 3], nodes[word + 7]]) {
      if (child & LEAF_BIT) {
        leaves.push({ first: child & 0xffffff, count: (child >>> 24) & 127 });
      } else {
        open.push(child);
      }
    }
  }
  return leaves;
}

describe('TinyBvh', () => {
  const mesh = buildTempleScene({ size: 'small', harp: true });
  let bvh: TinyBvh;

  beforeAll(async () => {
    bvh = await loadTinyBvh();
    bvh.load(mesh);
  });

  describe.each(BUILDER_IDS)('with the %s builder', (builder) => {
    it.each(LEAF_LIMITS)(
      'keeps every triangle in leaves of at most %i',
      (limit) => {
        const { nodes, slots } = bvh.build(builder, limit);
        const leaves = leavesOf(nodes);
        const found = new Set<number>();
        for (const { first, count } of leaves) {
          slots.subarray(first, first + count).forEach((t) => found.add(t));
        }
        const largest = leaves.reduce(
          (most, { count }) => Math.max(most, count),
          0
        );
        expect(largest).toBeLessThanOrEqual(limit);
        expect(found.size).toBe(mesh.triangleCount);
      }
    );

    it('finds the same hits as TinyBVH itself', () => {
      bvh.build(builder, 4);
      const camera = cameraFloats(CAMERA_VIEWS[0].camera, 16 / 9);
      const image = new HitImage(
        SIZE.width,
        SIZE.height,
        bvh.trace(camera, SIZE, 0, SIZE.height)
      );
      const origin = eyeOf(CAMERA_VIEWS[0].camera);
      const wrong = Array.from(
        { length: SIZE.width * SIZE.height },
        (_, pixel) => pixel
      ).filter((pixel) => {
        const x = pixel % SIZE.width;
        const y = Math.floor(pixel / SIZE.width);
        const direction = pixelDirection(camera, x, y, SIZE.width, SIZE.height);
        const reference = bvh.referenceDistance(origin, direction);
        const { distance } = image.at(pixel);
        return distance === null
          ? reference < FAR
          : Math.abs(distance / reference - 1) > 1e-3;
      });
      expect(wrong).toEqual([]);
    });
  });

  it('needs the fewest steps with spatial splits', () => {
    const camera = cameraFloats(CAMERA_VIEWS[0].camera, 16 / 9);
    const steps = (builder: 'sbvh' | 'binned') => {
      bvh.build(builder, 4);
      const words = bvh.trace(camera, SIZE, 0, SIZE.height);
      return new HitImage(SIZE.width, SIZE.height, words).stats().averageSteps;
    };
    expect(steps('sbvh') * 2).toBeLessThan(steps('binned'));
  });

  it('traces an image in parts as in one go', () => {
    bvh.build('sbvh', 4);
    const camera = cameraFloats(CAMERA_VIEWS[1].camera, 16 / 9);
    const parts = new HitImage(SIZE.width, SIZE.height);
    parts.setRows(0, bvh.trace(camera, SIZE, 0, 10));
    parts.setRows(10, bvh.trace(camera, SIZE, 10, SIZE.height));
    expect(parts.words).toEqual(bvh.trace(camera, SIZE, 0, SIZE.height));
  });

  it('labels all slots with the root at level 0 and splits them further down', () => {
    bvh.build('sbvh', 4);
    const boxes = (level: number) => new Set(bvh.labels(level)).size;
    expect(boxes(0)).toBe(1);
    expect(boxes(1)).toBe(2);
    expect(boxes(5)).toBeGreaterThan(boxes(3));
  });

  it('counts one step and one test for a lone triangle it looks at', async () => {
    const lone = new MeshBuilder();
    lone.triangle(
      [
        [-9, -9, -5],
        [9, -9, -5],
        [0, 9, -5],
      ],
      0
    );
    const small = await loadTinyBvh();
    small.load(lone.build());
    small.build('sweep', 4);
    // from the origin along -z
    const camera = new Float32Array([
      0, 0, 0, 0, 0, -1, 0.1, 0, 0, 0, 0.1, 0, 0, 1, 0,
    ]);
    const image = new HitImage(
      1,
      1,
      small.trace(camera, { width: 1, height: 1 }, 0, 1)
    );
    expect(image.at(0)).toMatchObject({
      distance: 5,
      steps: 1,
      tests: 1,
      lit: true,
    });
  });

  it('refuses to build without a scene', async () => {
    const empty = await loadTinyBvh();
    expect(() => empty.build('sbvh', 4)).toThrow('no scene');
  });
});
