import { packNormal } from './packed-normal';
import { add, cross, length, normalize, scale, sub, Vec3 } from './vec3';

/** Three vertices of four floats each, as TinyBVH takes them. */
export const FLOATS_PER_TRIANGLE = 12;
/** Three packed vertex normals and the material. */
export const ATTRIBUTES_PER_TRIANGLE = 4;

const FIRST_CAPACITY = 1 << 16;
/** Triangles smaller than this (in scene units²) are poles of a sphere, not geometry. */
const SMALLEST_AREA = 1e-12;
/** How far apart the surface is sampled for its normal, in parameter units. */
const NORMAL_STEP = 1e-4;

/** A surface over u and v, both 0–1. */
export type Surface = (u: number, v: number) => Vec3;

export interface Mesh {
  readonly triangleCount: number;
  readonly vertices: Float32Array<ArrayBuffer>;
  readonly attributes: Uint32Array<ArrayBuffer>;
}

/** Collects triangles in growing typed arrays. */
export class MeshBuilder {
  private vertices = new Float32Array(FIRST_CAPACITY * FLOATS_PER_TRIANGLE);
  private attributes = new Uint32Array(
    FIRST_CAPACITY * ATTRIBUTES_PER_TRIANGLE
  );
  private count = 0;

  /** Adds a triangle with one normal per corner, or its own flat one. */
  public triangle(
    corners: readonly [Vec3, Vec3, Vec3],
    material: number,
    normals?: readonly [Vec3, Vec3, Vec3]
  ): void {
    const [a, b, c] = corners;
    const face = cross(sub(b, a), sub(c, a));
    if (length(face) / 2 < SMALLEST_AREA) {
      return;
    }
    this.reserve();
    const flat = normalize(face);
    corners.forEach((corner, index) => {
      this.vertices.set(corner, this.count * FLOATS_PER_TRIANGLE + index * 4);
      this.attributes[this.count * ATTRIBUTES_PER_TRIANGLE + index] =
        packNormal(normals?.[index] ?? flat);
    });
    this.attributes[this.count * ATTRIBUTES_PER_TRIANGLE + 3] = material;
    this.count++;
  }

  public quad(
    corners: readonly [Vec3, Vec3, Vec3, Vec3],
    material: number,
    normals?: readonly [Vec3, Vec3, Vec3, Vec3]
  ): void {
    const [a, b, c, d] = corners;
    this.triangle(
      [a, b, c],
      material,
      normals && [normals[0], normals[1], normals[2]]
    );
    this.triangle(
      [a, c, d],
      material,
      normals && [normals[0], normals[2], normals[3]]
    );
  }

  public box(low: Vec3, high: Vec3, material: number): void {
    const corner = (index: number): Vec3 => [
      (index & 1 ? high : low)[0],
      (index & 2 ? high : low)[1],
      (index & 4 ? high : low)[2],
    ];
    for (const [a, b, c, d] of BOX_SIDES) {
      this.quad([corner(a), corner(b), corner(c), corner(d)], material);
    }
  }

  /** A smooth surface of `columns` × `rows` quads. */
  public surface(
    columns: number,
    rows: number,
    surface: Surface,
    material: number
  ): void {
    const points: Vec3[][] = [];
    const normals: Vec3[][] = [];
    for (let i = 0; i <= columns; i++) {
      points.push([]);
      normals.push([]);
      for (let j = 0; j <= rows; j++) {
        points[i].push(surface(i / columns, j / rows));
        normals[i].push(surfaceNormal(surface, i / columns, j / rows));
      }
    }
    for (let i = 0; i < columns; i++) {
      for (let j = 0; j < rows; j++) {
        this.quad(around(points, i, j), material, around(normals, i, j));
      }
    }
  }

  public build(): Mesh {
    return {
      triangleCount: this.count,
      vertices: this.vertices.slice(0, this.count * FLOATS_PER_TRIANGLE),
      attributes: this.attributes.slice(
        0,
        this.count * ATTRIBUTES_PER_TRIANGLE
      ),
    };
  }

  private reserve(): void {
    if ((this.count + 1) * FLOATS_PER_TRIANGLE <= this.vertices.length) {
      return;
    }
    const vertices = new Float32Array(this.vertices.length * 2);
    vertices.set(this.vertices);
    this.vertices = vertices;
    const attributes = new Uint32Array(this.attributes.length * 2);
    attributes.set(this.attributes);
    this.attributes = attributes;
  }
}

const BOX_SIDES = [
  [0, 2, 3, 1],
  [4, 5, 7, 6],
  [0, 1, 5, 4],
  [2, 6, 7, 3],
  [0, 4, 6, 2],
  [1, 3, 7, 5],
] as const;

const around = (
  grid: readonly (readonly Vec3[])[],
  i: number,
  j: number
): [Vec3, Vec3, Vec3, Vec3] => [
  grid[i][j],
  grid[i + 1][j],
  grid[i + 1][j + 1],
  grid[i][j + 1],
];

function surfaceNormal(surface: Surface, u: number, v: number): Vec3 {
  // a step inside the surface, so the pole of a sphere has a normal too
  const inside = Math.min(1 - 2 * NORMAL_STEP, Math.max(2 * NORMAL_STEP, v));
  const along = sub(
    surface(u + NORMAL_STEP, inside),
    surface(u - NORMAL_STEP, inside)
  );
  const across = sub(
    surface(u, inside + NORMAL_STEP),
    surface(u, inside - NORMAL_STEP)
  );
  return normalize(cross(normalize(along), normalize(across)));
}

/** A tube around `path`; `ridges` bumps around it, turned by `twist` radians. */
export function tube(
  path: (t: number) => Vec3,
  radius: number,
  { ridges, twist }: { readonly ridges: number; readonly twist: number }
): Surface {
  const pathStep = 1e-3;
  return (u, v) => {
    const center = path(u);
    const tangent = normalize(sub(path(u + pathStep), path(u - pathStep)));
    const side = normalize(cross(tangent, [0.31, 0.9, 0.23]));
    const up = cross(tangent, side);
    const turn = v * 2 * Math.PI;
    const angle = turn + u * twist;
    const bumpy = radius * (1 + 0.12 * Math.cos(turn * ridges));
    return add(
      center,
      add(
        scale(side, Math.cos(angle) * bumpy),
        scale(up, Math.sin(angle) * bumpy)
      )
    );
  };
}
