import { MATERIALS } from './materials';
import { Mesh, MeshBuilder, tube } from './mesh-builder';
import { seededRandom } from './random';
import { add, cross, normalize, scale, sub, Vec3 } from './vec3';

export const SCENE_SIZES = ['small', 'medium', 'large'] as const;
export type SceneSize = (typeof SCENE_SIZES)[number];

export interface SceneRequest {
  readonly size: SceneSize;
  /** the diagonal strings around the knot, hard for boxes */
  readonly harp: boolean;
}

const SEED = 7;
const TURN = 2 * Math.PI;
/** How finely the curved parts are divided, and how deep the sponges go. */
const DETAIL: Readonly<Record<SceneSize, { factor: number; sponge: number }>> =
  {
    small: { factor: 0.5, sponge: 2 },
    medium: { factor: 1, sponge: 3 },
    large: { factor: 1.6, sponge: 3 },
  };

const COLUMN_SIDES = [-1, 1];
const COLUMNS_PER_SIDE = 8;
const COLUMN_DISTANCE = 5;
const COLUMN_SPACING = 2.6;
const COLUMN_HEIGHT = 5;
const CAPITAL_TOP = 5.25;
const FIRST_COLUMN_Z = -12;
/** the middle of the temple, where the knot floats */
const CENTER_Z = -3;
const STRINGS = 72;
const STRING_RADIUS = 0.014;
const SPHERES = 26;
const GRASS_BLADES = 60_000;

/**
 * The temple of knots: everything generated from one seed, so the scene
 * needs no model files. The harp's long diagonal strings fill their boxes
 * badly on purpose; the rest is what an everyday scene looks like.
 */
export function buildTempleScene({ size, harp }: SceneRequest): Mesh {
  const mesh = new MeshBuilder();
  const { factor, sponge } = DETAIL[size];
  const parts: Parts = {
    mesh,
    random: seededRandom(SEED),
    detail: (segments) => Math.max(3, Math.round(segments * factor)),
  };
  addFloor(parts);
  addColonnades(parts);
  addRibs(parts);
  addKnot(parts);
  addPedestal(parts);
  addSponge(mesh, [-3.6, 0.03, -1.6], 1.35, sponge);
  addSponge(mesh, [2.3, 0.03, -6.2], 1.35, sponge);
  addSpheres(parts);
  addGrass(parts);
  if (harp) {
    addHarp(mesh);
  }
  return mesh.build();
}

interface Parts {
  readonly mesh: MeshBuilder;
  readonly random: () => number;
  /** segments of a curved part at the scene's size */
  readonly detail: (segments: number) => number;
}

function addFloor({ mesh, random }: Parts): void {
  const gap = 0.02;
  for (let x = -10; x < 10; x++) {
    for (let z = -14; z < 10; z++) {
      mesh.box(
        [x + gap, -0.2, z + gap],
        [x + 1 - gap, random() * 0.03, z + 1 - gap],
        (x + z) & 1 ? MATERIALS.paleTile : MATERIALS.darkTile
      );
    }
  }
}

function addColonnades({ mesh, detail }: Parts): void {
  for (const side of COLUMN_SIDES) {
    for (let index = 0; index < COLUMNS_PER_SIDE; index++) {
      const x = side * COLUMN_DISTANCE;
      const z = FIRST_COLUMN_Z + index * COLUMN_SPACING;
      addColumn(mesh, x, z, detail);
      if (index < COLUMNS_PER_SIDE - 1) {
        const arch = COLUMN_SPACING / 2;
        mesh.surface(
          detail(40),
          detail(14),
          (u, v) => {
            const along = u * Math.PI;
            const around = v * TURN;
            const radius = arch + Math.cos(around) * 0.16;
            return [
              x + Math.sin(around) * 0.3,
              CAPITAL_TOP + Math.sin(along) * radius,
              z + arch - Math.cos(along) * radius,
            ];
          },
          MATERIALS.marble
        );
      }
    }
  }
}

function addColumn(
  mesh: MeshBuilder,
  x: number,
  z: number,
  detail: Parts['detail']
): void {
  const flutes = 10;
  const half = 0.65;
  mesh.surface(
    detail(96),
    detail(40),
    (u, v) => {
      const angle = u * TURN;
      const y = v * COLUMN_HEIGHT;
      const flare =
        0.42 -
        0.07 * v +
        0.14 * Math.exp(-y * 6) +
        0.16 * Math.exp(-(COLUMN_HEIGHT - y) * 5);
      const radius = flare * (1 - 0.09 * Math.abs(Math.sin(angle * flutes)));
      const turned = angle + v * 0.9;
      return [x + Math.cos(turned) * radius, y, z + Math.sin(turned) * radius];
    },
    MATERIALS.marble
  );
  mesh.box(
    [x - half, 0, z - half],
    [x + half, 0.22, z + half],
    MATERIALS.marble
  );
  mesh.box(
    [x - half, COLUMN_HEIGHT, z - half],
    [x + half, CAPITAL_TOP, z + half],
    MATERIALS.marble
  );
}

function addRibs({ mesh, detail }: Parts): void {
  for (let index = 0; index < COLUMNS_PER_SIDE; index++) {
    const z = FIRST_COLUMN_Z + index * COLUMN_SPACING;
    mesh.surface(
      detail(90),
      detail(12),
      (u, v) => {
        const along = u * Math.PI;
        const around = v * TURN;
        const radius = COLUMN_DISTANCE + Math.cos(around) * 0.15;
        return [
          -Math.cos(along) * radius,
          CAPITAL_TOP + Math.sin(along) * radius * 0.62,
          z + Math.sin(around) * 0.15,
        ];
      },
      MATERIALS.marble
    );
  }
}

function addKnot({ mesh, detail }: Parts): void {
  const path = (t: number): Vec3 => {
    const angle = t * TURN;
    const radius = 1.15 + 0.48 * Math.cos(5 * angle);
    return [
      radius * Math.cos(2 * angle),
      2.75 + 0.59 * Math.sin(5 * angle),
      CENTER_Z + radius * Math.sin(2 * angle),
    ];
  };
  // whole turns, so the twisted ridges meet where the knot closes
  const twist = 10 * TURN;
  mesh.surface(
    detail(1100),
    detail(36),
    tube(path, 0.17, { ridges: 6, twist }),
    MATERIALS.gold
  );
}

function addPedestal({ mesh, detail }: Parts): void {
  const steps = [1.5, 1.35, 1.2, 1.05];
  const height = 0.22;
  steps.forEach((radius, index) => {
    const bottom = index * height;
    const ring = (u: number, r: number, y: number): Vec3 => [
      Math.cos(u * TURN) * r,
      y,
      CENTER_Z + Math.sin(u * TURN) * r,
    ];
    mesh.surface(
      detail(120),
      detail(4),
      (u, v) => ring(u, radius, bottom + v * height),
      MATERIALS.slate
    );
    mesh.surface(
      detail(120),
      detail(4),
      (u, v) => ring(u, radius * (1 - v), bottom + height),
      MATERIALS.slate
    );
  });
}

/** A Menger sponge: each level leaves out the middle of every side. */
function addSponge(
  mesh: MeshBuilder,
  low: Vec3,
  size: number,
  level: number
): void {
  if (level === 0) {
    mesh.box(low, add(low, [size, size, size]), MATERIALS.sponge);
    return;
  }
  const third = size / 3;
  for (let index = 0; index < 27; index++) {
    const cell: Vec3 = [
      index % 3,
      Math.floor(index / 3) % 3,
      Math.floor(index / 9),
    ];
    if (cell.filter((place) => place === 1).length < 2) {
      addSponge(mesh, add(low, scale(cell, third)), third, level - 1);
    }
  }
}

function addSpheres({ mesh, random, detail }: Parts): void {
  const colors = [MATERIALS.ruby, MATERIALS.glass, MATERIALS.mirror];
  for (let index = 0; index < SPHERES; index++) {
    const radius = 0.12 + random() * 0.3;
    const x = (random() * 2 - 1) * 3.9;
    const z = random() * 13 - 11;
    if (Math.hypot(x, z - CENTER_Z) < 2.2) {
      continue; // the pedestal stands there
    }
    mesh.surface(
      detail(40),
      detail(20),
      (u, v) => [
        x + Math.cos(u * TURN) * Math.sin(v * Math.PI) * radius,
        radius + 0.03 - Math.cos(v * Math.PI) * radius,
        z + Math.sin(u * TURN) * Math.sin(v * Math.PI) * radius,
      ],
      colors[index % colors.length]
    );
  }
}

function addGrass({ mesh, random, detail }: Parts): void {
  const width = 0.03;
  for (let index = 0; index < detail(GRASS_BLADES); index++) {
    const side = random() < 0.5 ? -1 : 1;
    const x = side * (6 + random() * 3.5);
    const z = random() * 23 - 13.5;
    const height = 0.15 + random() * 0.45;
    const angle = random() * TURN;
    const lean: Vec3 = [
      (random() - 0.5) * 0.35,
      height,
      (random() - 0.5) * 0.35,
    ];
    const foot: Vec3 = [x, 0, z];
    mesh.triangle(
      [
        foot,
        add(foot, [Math.cos(angle) * width, 0, Math.sin(angle) * width]),
        add(foot, lean),
      ],
      MATERIALS.grass
    );
  }
}

function addHarp(mesh: MeshBuilder): void {
  const lean = 2.2;
  for (let index = 0; index < STRINGS; index++) {
    const angle = (index / STRINGS) * TURN;
    const low: Vec3 = [
      Math.cos(angle) * 2,
      0.05,
      CENTER_Z + Math.sin(angle) * 2,
    ];
    const high: Vec3 = [
      Math.cos(angle + lean) * 3.1,
      7.1,
      CENTER_Z + Math.sin(angle + lean) * 3.1,
    ];
    const along = normalize(sub(high, low));
    const side = scale(normalize(cross(along, [0, 1, 0.1])), STRING_RADIUS);
    const front = cross(along, side);
    const edges = [side, front, scale(side, -1), scale(front, -1)];
    edges.forEach((edge, corner) => {
      const next = edges[(corner + 1) % edges.length];
      mesh.quad(
        [add(low, edge), add(low, next), add(high, next), add(high, edge)],
        MATERIALS.string
      );
    });
  }
}
