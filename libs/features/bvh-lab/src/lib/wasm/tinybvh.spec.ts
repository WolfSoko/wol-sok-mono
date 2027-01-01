import {
  BUILDER_IDS,
  BuilderId,
  LEAF_LIMITS,
  LeafLimit,
  leafLimitOf,
  NODE_WIDTHS,
  NodeWidth,
  SideId,
  Variant,
} from '../builders';
import { CAMERA_VIEWS, cameraFloats, eyeOf, pixelDirection } from '../camera';
import { readBoxes } from '../boxes/level-boxes';
import { HitImage } from '../hits';
import { Box, readWalk } from '../ray/ray-walk';
import { FLOATS_PER_TRIANGLE, MeshBuilder } from '../scene/mesh-builder';
import { buildTempleScene } from '../scene/temple-scene';
import { loadTinyBvh } from '../testing/load-tinybvh';
import { TinyBvh } from './tinybvh';

const SIZE = { width: 64, height: 36 };
/** TinyBVH's distance for a miss */
const FAR = 1e30;
const WHOLE_TREE = 100;
/** counting out the boxes of every level would take too long */
const DEEPEST_COMPARED = 10;
/** what rounding may cost a box, in scene units */
const TINY = 1e-4;

const variant = (
  builder: BuilderId,
  width: NodeWidth = 2,
  leafLimit: LeafLimit = 4
): Variant => ({ builder, width, leafLimit });

describe('TinyBvh', () => {
  const mesh = buildTempleScene({ size: 'small', harp: true });
  let bvh: TinyBvh;

  beforeAll(async () => {
    bvh = await loadTinyBvh();
    bvh.load(mesh);
  });

  const camera = cameraFloats(CAMERA_VIEWS[0].camera, 16 / 9);
  const traced = (side: SideId) =>
    new HitImage(
      SIZE.width,
      SIZE.height,
      bvh.trace(side, camera, SIZE, 0, SIZE.height)
    );

  /** pixels where the walk and TinyBVH's own closest hit disagree */
  const wrongPixels = (side: SideId): number[] => {
    const image = traced(side);
    const origin = eyeOf(CAMERA_VIEWS[0].camera);
    return Array.from(
      { length: SIZE.width * SIZE.height },
      (_, pixel) => pixel
    ).filter((pixel) => {
      const x = pixel % SIZE.width;
      const y = Math.floor(pixel / SIZE.width);
      const direction = pixelDirection(camera, x, y, SIZE.width, SIZE.height);
      const reference = bvh.referenceDistance(side, origin, direction);
      const { distance } = image.at(pixel);
      return distance === null
        ? reference < FAR
        : Math.abs(distance / reference - 1) > 1e-3;
    });
  };

  describe.each(NODE_WIDTHS)('with %i boxes per node', (width) => {
    it.each(BUILDER_IDS)('keeps every triangle of the %s tree', (builder) => {
      for (const leafLimit of LEAF_LIMITS) {
        const { slots } = bvh.build('a', variant(builder, width, leafLimit));
        expect(new Set(slots).size).toBe(mesh.triangleCount);
        // every slot lies in a leaf the walk can reach
        const labels = bvh.labels('a', WHOLE_TREE);
        expect(labels.every((label) => label > 0)).toBe(true);
        // and the boxes at the end of the tree keep to the limit
        const perLeaf = new Map<number, number>();
        labels.forEach((l) => perLeaf.set(l, (perLeaf.get(l) ?? 0) + 1));
        const largest = [...perLeaf.values()].reduce((a, b) => Math.max(a, b));
        expect(largest).toBeLessThanOrEqual(
          leafLimitOf(variant(builder, width, leafLimit))
        );
      }
    });

    it.each(BUILDER_IDS)('finds the same hits as TinyBVH: %s', (builder) => {
      for (const leafLimit of [4, 127] as const) {
        bvh.build('a', variant(builder, width, leafLimit));
        expect(wrongPixels('a')).toEqual([]);
      }
    });
  });

  describe.each(NODE_WIDTHS)('following one ray, %i per node', (width) => {
    it.each(BUILDER_IDS)('tells what the picture counts: %s', (builder) => {
      for (const leafLimit of [4, 127] as const) {
        bvh.build('a', variant(builder, width, leafLimit));
        const image = traced('a');
        const different: number[] = [];
        for (let pixel = 0; pixel < SIZE.width * SIZE.height; pixel += 7) {
          const x = pixel % SIZE.width;
          const y = Math.floor(pixel / SIZE.width);
          const steps = readWalk(bvh.record('a', { camera, ...SIZE, x, y }));
          const hit = image.at(pixel);
          const tests = steps.reduce((sum, s) => sum + s.triangles.length, 0);
          const last = steps[steps.length - 1];
          if (
            steps.length !== hit.steps ||
            tests !== hit.tests ||
            last.nearest !== hit.distance
          ) {
            different.push(pixel);
          }
        }
        expect(different).toEqual([]);
      }
    });

    it('reads only boxes that waited, and leaves none behind', () => {
      bvh.build('a', variant('hploc', width));
      const steps = readWalk(
        bvh.record('a', { camera, ...SIZE, x: 32, y: 18 })
      );
      expect(steps.length).toBeGreaterThan(5);
      steps.slice(1).forEach((step, index) => {
        const before = steps[index];
        // it was waiting or just hit
        expect([...before.waiting, ...before.hit]).toContain(step.node);
        expect(step.waiting).not.toContain(step.node);
      });
      const last = steps[steps.length - 1];
      expect(last.waiting).toEqual([]);
    });
  });

  it('needs fewer steps the wider the nodes, and as many triangle tests', () => {
    const [two, four, eight] = NODE_WIDTHS.map((width) => {
      bvh.build('a', variant('sbvh', width));
      return traced('a').stats();
    });
    expect(four.averageSteps).toBeLessThan(two.averageSteps * 0.7);
    expect(eight.averageSteps).toBeLessThan(four.averageSteps);
    expect(four.averageTests).toBeLessThan(two.averageTests * 1.3);
  });

  it('finds the same shadows through every width', () => {
    const shadows = NODE_WIDTHS.map((width) => {
      bvh.build('a', variant('sbvh', width));
      const image = traced('a');
      return Array.from(
        { length: SIZE.width * SIZE.height },
        (_, pixel) => image.at(pixel).lit
      );
    });
    expect(new Set(shadows[0]).size).toBe(2);
    expect(shadows[1]).toEqual(shadows[0]);
    expect(shadows[2]).toEqual(shadows[0]);
  });

  it('keeps one side while the other is built, cleared and built again', () => {
    bvh.build('a', variant('sbvh', 8));
    const before = traced('a').words;
    bvh.build('b', variant('hploc', 4));
    expect(wrongPixels('b')).toEqual([]);
    bvh.clear('b');
    bvh.build('b', variant('binned', 2));
    expect(traced('a').words).toEqual(before);
    bvh.clear('b');
  });

  it('needs the fewest steps with spatial splits', () => {
    const steps = (builder: 'sbvh' | 'binned') => {
      bvh.build('a', variant(builder));
      return traced('a').stats().averageSteps;
    };
    expect(steps('sbvh') * 2).toBeLessThan(steps('binned'));
  });

  it('traces an image in parts as in one go', () => {
    bvh.build('a', variant('sbvh'));
    const parts = new HitImage(SIZE.width, SIZE.height);
    parts.setRows(0, bvh.trace('a', camera, SIZE, 0, 10));
    parts.setRows(10, bvh.trace('a', camera, SIZE, 10, SIZE.height));
    expect(parts.words).toEqual(bvh.trace('a', camera, SIZE, 0, SIZE.height));
  });

  it.each(NODE_WIDTHS)(
    'splits the boxes level by level with %i per node',
    (width) => {
      bvh.build('a', variant('sbvh', width));
      const boxes = (level: number) => new Set(bvh.labels('a', level)).size;
      expect(boxes(0)).toBe(1);
      expect(boxes(1)).toBeGreaterThan(1);
      expect(boxes(1)).toBeLessThanOrEqual(width);
      expect(boxes(4)).toBeGreaterThan(boxes(2));
    }
  );

  describe.each(NODE_WIDTHS)('the boxes of a level, %i per node', (width) => {
    it.each(BUILDER_IDS)('hold the triangles of their label: %s', (builder) => {
      const { slots, depth } = bvh.build('a', variant(builder, width));
      // spatial splits cut triangles: only a part of one lies in each box
      const cut = new Set(slots).size < slots.length;
      for (const level of [0, 1, 4, depth]) {
        const labels = bvh.labels('a', level);
        const { count, words } = bvh.boxes('a', level, Infinity);
        const boxes = readBoxes(words);
        expect(boxes).toHaveLength(count);
        expect(new Set(boxes.map(({ label }) => label))).toEqual(
          new Set(labels)
        );
        const byLabel = new Map(boxes.map((box) => [box.label, box]));
        const outside = Array.from(slots).filter((triangle, slot) => {
          const box = byLabel.get(labels[slot]);
          const corners = [0, 4, 8].map((corner) => {
            const at = triangle * FLOATS_PER_TRIANGLE + corner;
            return Array.from(mesh.vertices.subarray(at, at + 3));
          });
          return ![0, 1, 2].every((axis) => {
            const places = corners.map((corner) => corner[axis]);
            const low = box?.low[axis] ?? Infinity;
            const high = box?.high[axis] ?? -Infinity;
            return cut
              ? Math.min(...places) <= high + TINY &&
                  Math.max(...places) >= low - TINY
              : Math.min(...places) >= low - TINY &&
                  Math.max(...places) <= high + TINY;
          });
        });
        expect(outside).toEqual([]);
      }
    });

    it.each(BUILDER_IDS)(
      'are the ones a ray is tested against, many levels down: %s',
      (builder) => {
        const { depth } = bvh.build('a', variant(builder, width));
        const keyOf = ({ low, high }: Box) => [...low, ...high].join(' ');
        const levels = Array.from(
          { length: Math.min(depth, DEEPEST_COMPARED) + 1 },
          (_, level) =>
            new Set(readBoxes(bvh.boxes('a', level, Infinity).words).map(keyOf))
        );
        let deepest = 0;
        for (const [x, y] of [
          [32, 18],
          [20, 25],
          [45, 10],
        ]) {
          // the levels below each waiting box; a child may be as large as its
          // parent, so the same box can stand on several
          const below = new Map([['root', new Set([1])]]);
          readWalk(bvh.record('a', { camera, ...SIZE, x, y })).forEach(
            ({ node, hit, missed }, step) => {
              const tested = [...hit, ...missed].map(keyOf);
              const known = [
                ...(below.get(step === 0 ? 'root' : keyOf(node)) ?? []),
              ];
              const possible = known.filter(
                (level) =>
                  level > DEEPEST_COMPARED ||
                  tested.every((key) => levels[level]?.has(key))
              );
              expect(possible).not.toEqual([]);
              for (const key of hit.map(keyOf)) {
                const next = possible.map((level) => level + 1);
                below.set(key, new Set([...(below.get(key) ?? []), ...next]));
              }
              if (hit.length > 0) {
                deepest = Math.max(deepest, Math.min(...possible));
              }
            }
          );
        }
        expect(deepest).toBeGreaterThan(2);
      }
    );

    it('are the ones a ray is tested against', () => {
      bvh.build('a', variant('sbvh', width));
      const [first] = readWalk(
        bvh.record('a', { camera, ...SIZE, x: 32, y: 18 })
      );
      const tested = [...first.hit, ...first.missed];
      const drawn = readBoxes(bvh.boxes('a', 1, Infinity).words);
      expect(drawn.map(({ low, high }) => ({ low, high }))).toEqual(
        expect.arrayContaining(tested)
      );
      expect(drawn).toHaveLength(tested.length);
    });

    it('are only counted when there are too many', () => {
      bvh.build('a', variant('sbvh', width));
      const all = bvh.boxes('a', 4, Infinity);
      const { count, words } = bvh.boxes('a', 4, all.count - 1);
      expect(count).toBe(all.count);
      expect(words).toHaveLength(0);
      expect(bvh.boxes('a', 4, all.count).words).toEqual(all.words);
    });
  });

  it.each(NODE_WIDTHS)(
    'counts one step and one test for a lone triangle, %i per node',
    async (width) => {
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
      small.build('a', variant('sweep', width));
      // from the origin along -z
      const ahead = new Float32Array([
        0, 0, 0, 0, 0, -1, 0.1, 0, 0, 0, 0.1, 0, 0, 1, 0,
      ]);
      const pixel = { width: 1, height: 1 };
      const image = new HitImage(1, 1, small.trace('a', ahead, pixel, 0, 1));
      expect(image.at(0)).toMatchObject({
        distance: 5,
        steps: 1,
        tests: 1,
        lit: true,
      });
    }
  );

  it('refuses to build without a scene', async () => {
    const empty = await loadTinyBvh();
    expect(() => empty.build('a', variant('sbvh'))).toThrow('no scene');
  });
});
