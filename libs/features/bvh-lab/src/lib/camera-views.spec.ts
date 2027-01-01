import { CAMERA_VIEWS, cameraFloats, eyeOf } from './camera';
import { HitImage } from './hits';
import {
  ATTRIBUTES_PER_TRIANGLE,
  FLOATS_PER_TRIANGLE,
} from './scene/mesh-builder';
import { buildTempleScene, SCENE_SIZES } from './scene/temple-scene';
import { loadTinyBvh } from './testing/load-tinybvh';

/** pixels this close fill the picture with one surface */
const TOO_CLOSE = 1.5;
const MOST_TOO_CLOSE = 0.05;
/** one material may not take more of the picture than this */
const MOST_OF_ONE_MATERIAL = 0.7;
const FEWEST_MATERIALS = 5;
const SHAPES = [
  { shape: 'narrow', width: 45, height: 80 },
  { shape: 'normal', width: 96, height: 54 },
  { shape: 'very wide', width: 128, height: 36 },
];

describe.each(SCENE_SIZES)('the camera views in the %s scene', (size) => {
  const mesh = buildTempleScene({ size, harp: true });
  const ready = loadTinyBvh().then((bvh) => {
    bvh.load(mesh);
    const variant = { builder: 'bonsai', width: 2, leafLimit: 4 } as const;
    return { bvh, slots: bvh.build('a', variant).slots };
  });

  it.each(
    CAMERA_VIEWS.flatMap((view) =>
      SHAPES.map((shape) => ({ ...view, ...shape }))
    )
  )(
    'shows the temple, not one surface: $label, $shape',
    async ({ camera, width, height }) => {
      const { bvh, slots } = await ready;
      const floats = cameraFloats(camera, width / height);
      const frame = { width, height };
      const image = new HitImage(
        width,
        height,
        bvh.trace('a', floats, frame, 0, height)
      );
      const materials = new Map<number, number>();
      let close = 0;
      for (let pixel = 0; pixel < width * height; pixel++) {
        const { distance, slot } = image.at(pixel);
        const material =
          distance === null
            ? -1
            : mesh.attributes[slots[slot] * ATTRIBUTES_PER_TRIANGLE + 3];
        materials.set(material, (materials.get(material) ?? 0) + 1);
        close += distance !== null && distance < TOO_CLOSE ? 1 : 0;
      }
      const pixels = width * height;
      expect(close / pixels).toBeLessThan(MOST_TOO_CLOSE);
      expect(Math.max(...materials.values()) / pixels).toBeLessThan(
        MOST_OF_ONE_MATERIAL
      );
      expect(materials.size).toBeGreaterThanOrEqual(FEWEST_MATERIALS);
    }
  );

  it.each(CAMERA_VIEWS)('keeps the camera out of things: $label', (view) => {
    const eye = eyeOf(view.camera);
    let nearest = Infinity;
    for (let at = 0; at < mesh.vertices.length; at += FLOATS_PER_TRIANGLE / 3) {
      nearest = Math.min(
        nearest,
        Math.hypot(
          mesh.vertices[at] - eye[0],
          mesh.vertices[at + 1] - eye[1],
          mesh.vertices[at + 2] - eye[2]
        )
      );
    }
    expect(nearest).toBeGreaterThan(1);
  });
});
