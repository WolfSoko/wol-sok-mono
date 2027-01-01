import { NODE_WIDTHS } from '../builders';
import { HitImage } from '../hits';
import { MATERIALS } from '../scene/materials';
import { MeshBuilder } from '../scene/mesh-builder';
import { Vec3 } from '../scene/vec3';
import { loadTinyBvh } from '../testing/load-tinybvh';
import { TinyBvh } from '../wasm/tinybvh';
import { lightFloats, LightSettings, SUM_FLOATS } from './light';

const SIZE = { width: 24, height: 24 };
const PASSES = 16;
const NIGHT: LightSettings = {
  bounces: 4,
  sun: false,
  sunHeight: 0.5,
  lamps: false,
};
/** looking straight down on the middle of a large square, from 4 above */
const DOWN = new Float32Array([
  0, 4, 0, 0, -1, 0, 0.3, 0, 0, 0, 0, -0.3, 0, 1, 0,
]);

/** a horizontal square whose normals point up */
function plate(
  mesh: MeshBuilder,
  height: number,
  reach: number,
  material: number
): void {
  const at = (x: number, z: number): Vec3 => [x * reach, height, z * reach];
  mesh.triangle([at(-1, -1), at(-1, 1), at(1, 1)], material);
  mesh.triangle([at(-1, -1), at(1, 1), at(1, -1)], material);
}

interface Lit {
  readonly color: Vec3;
  readonly steps: number;
  readonly rays: number;
}

describe('the full light', () => {
  let bvh: TinyBvh;
  beforeAll(async () => (bvh = await loadTinyBvh()));

  /** the average over the picture and all passes */
  function lit(
    build: (mesh: MeshBuilder) => void,
    settings: Partial<LightSettings> = {},
    width: 2 | 4 | 8 = 2
  ): Lit {
    const mesh = new MeshBuilder();
    build(mesh);
    bvh.load(mesh.build());
    bvh.build('a', { builder: 'sweep', width, leafLimit: 4 });
    const total = new Array<number>(SUM_FLOATS).fill(0);
    for (let pass = 0; pass < PASSES; pass++) {
      const light = lightFloats({ ...NIGHT, ...settings }, pass);
      bvh
        .light('a', DOWN, light, SIZE, 0, SIZE.height)
        .forEach((value, index) => (total[index % SUM_FLOATS] += value));
    }
    const count = SIZE.width * SIZE.height * PASSES;
    const [red, green, blue, steps, rays] = total.map((sum) => sum / count);
    return { color: [red, green, blue], steps, rays };
  }
  const floor =
    (material: number) =>
    (mesh: MeshBuilder): void =>
      plate(mesh, 0, 50, material);
  const roofed =
    (material: number) =>
    (mesh: MeshBuilder): void => {
      plate(mesh, 0, 50, material);
      plate(mesh, 9, 50, MATERIALS.marble);
    };

  it('keeps the sun out below a roof, and lamps too', () => {
    const dark = lit(roofed(MATERIALS.marble));
    const sun = lit(roofed(MATERIALS.marble), { sun: true });
    expect(sun.color).toEqual(dark.color);
    const open = lit(floor(MATERIALS.marble), { sun: true });
    expect(open.color[0]).toBeGreaterThan(dark.color[0] * 2);
    const lamps = lit(floor(MATERIALS.marble), { lamps: true });
    const without = lit(floor(MATERIALS.marble));
    expect(lamps.color[0]).toBeGreaterThan(without.color[0] * 1.1);
    const walled = (mesh: MeshBuilder) => {
      plate(mesh, 0, 50, MATERIALS.marble);
      // walls around what the camera sees, higher than any lamp
      mesh.box([-2, 0, -2], [-1.9, 90, 2], MATERIALS.marble);
      mesh.box([1.9, 0, -2], [2, 90, 2], MATERIALS.marble);
      mesh.box([-2, 0, -2], [2, 90, -1.9], MATERIALS.marble);
      mesh.box([-2, 0, 1.9], [2, 90, 2], MATERIALS.marble);
    };
    expect(lit(walled, { lamps: true }).color).toEqual(lit(walled).color);
  });

  it('gives a mirror nothing without a bounce, and the sky with one', () => {
    const none = lit(floor(MATERIALS.mirror), { bounces: 0 });
    expect(none.color).toEqual([0, 0, 0]);
    expect(none.rays).toBe(1);
    const one = lit(floor(MATERIALS.mirror), { bounces: 1 });
    expect(one.rays).toBe(2);
    // straight up is the zenith, in the colour of the mirror
    const [, , , , , , , , ...sky] = lightFloats(NIGHT, 0);
    expect(one.color[2] / (sky[2] * 0.97)).toBeCloseTo(1, 1);
  });

  it('never throws back more light than there is', () => {
    const [, , , , , , , , zr, zg, zb, , hr, hg, hb] = lightFloats(NIGHT, 0);
    const brightest = [Math.max(zr, hr), Math.max(zg, hg), Math.max(zb, hb)];
    for (const material of Object.values(MATERIALS)) {
      for (const bounces of [0, 1, 8]) {
        const { color } = lit(floor(material), { bounces });
        color.forEach((part, index) =>
          expect(part).toBeLessThanOrEqual(brightest[index] * 1.01)
        );
      }
    }
  });

  it('lets light through glass, bent the right way', () => {
    // a thick pane: straight down it shows the floor below it
    const pane = (mesh: MeshBuilder) => {
      plate(mesh, 0, 50, MATERIALS.ruby);
      mesh.box([-9, 1, -9], [9, 2, 9], MATERIALS.glass);
    };
    const through = lit(pane, { bounces: 4 });
    expect(through.color[0]).toBeGreaterThan(through.color[1] * 2);
    // in and out again takes two bounces
    const stuck = lit(pane, { bounces: 1 });
    expect(stuck.color[0]).toBeLessThan(through.color[0] / 3);
  });

  it('mirrors more in a coat the flatter it is looked at', () => {
    const rays = (camera: Float32Array) => {
      const mesh = new MeshBuilder();
      plate(mesh, 0, 50, MATERIALS.darkTile);
      bvh.load(mesh.build());
      bvh.build('a', { builder: 'sweep', width: 2, leafLimit: 4 });
      const sums = bvh.light(
        'a',
        camera,
        lightFloats(NIGHT, 0),
        SIZE,
        0,
        SIZE.height
      );
      let blue = 0;
      for (let at = 2; at < sums.length; at += SUM_FLOATS) {
        blue += sums[at];
      }
      return blue;
    };
    const flat = new Float32Array([
      0, 0.3, 0, 0, -0.1, -1, 0.05, 0, 0, 0, 0.02, 0, 0, 1, 0,
    ]);
    expect(rays(flat)).toBeGreaterThan(rays(DOWN) * 2);
  });

  it('draws the same through every width, pass by pass', () => {
    const [two, four, eight] = NODE_WIDTHS.map((width) =>
      lit(
        (mesh) => {
          plate(mesh, 0, 50, MATERIALS.paleTile);
          mesh.box([-0.5, 1, -0.5], [0.5, 2, 0.5], MATERIALS.glass);
        },
        { sun: true, lamps: true },
        width
      )
    );
    expect(four.color).toEqual(two.color);
    expect(eight.color).toEqual(two.color);
    expect(four.rays).toBe(two.rays);
  });

  it('counts the steps of all rays, and takes a new sample each pass', () => {
    const mesh = new MeshBuilder();
    plate(mesh, 0, 50, MATERIALS.paleTile);
    bvh.load(mesh.build());
    bvh.build('a', { builder: 'sweep', width: 2, leafLimit: 4 });
    const pass = (number: number) =>
      bvh.light(
        'a',
        DOWN,
        lightFloats({ ...NIGHT, sun: true }, number),
        SIZE,
        0,
        SIZE.height
      );
    expect(pass(3)).toEqual(pass(3));
    expect(pass(3)).not.toEqual(pass(4));
    const image = new HitImage(
      SIZE.width,
      SIZE.height,
      bvh.trace('a', DOWN, SIZE, 0, SIZE.height)
    );
    // one ray ahead and one to the sun, each with at least a step
    expect(pass(0)[3]).toBeGreaterThanOrEqual(image.at(0).steps * 2);
  });
});
