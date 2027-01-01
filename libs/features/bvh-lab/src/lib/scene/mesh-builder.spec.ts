import { ATTRIBUTES_PER_TRIANGLE, MeshBuilder } from './mesh-builder';
import { packNormal, unpackNormal } from './packed-normal';
import { dot, normalize, Vec3 } from './vec3';

describe('MeshBuilder', () => {
  it('builds a box of 12 triangles', () => {
    const mesh = new MeshBuilder();
    mesh.box([0, 0, 0], [1, 2, 3], 4);
    const built = mesh.build();
    expect(built.triangleCount).toBe(12);
    expect(built.attributes[3]).toBe(4);
  });

  it('drops triangles without an area', () => {
    const mesh = new MeshBuilder();
    mesh.triangle(
      [
        [0, 0, 0],
        [1, 1, 1],
        [2, 2, 2],
      ],
      0
    );
    expect(mesh.build().triangleCount).toBe(0);
  });

  it('keeps every triangle when it grows', () => {
    const mesh = new MeshBuilder();
    for (let x = 0; x < 70_000; x++) {
      mesh.triangle(
        [
          [x, 0, 0],
          [x + 1, 0, 0],
          [x, 1, 0],
        ],
        1
      );
    }
    const { vertices, triangleCount } = mesh.build();
    expect(triangleCount).toBe(70_000);
    expect(vertices[69_999 * 12]).toBe(69_999);
  });

  it('gives a sphere normals that point away from its middle, poles included', () => {
    const mesh = new MeshBuilder();
    mesh.surface(
      24,
      12,
      (u, v) => [
        Math.cos(u * 2 * Math.PI) * Math.sin(v * Math.PI),
        -Math.cos(v * Math.PI),
        Math.sin(u * 2 * Math.PI) * Math.sin(v * Math.PI),
      ],
      0
    );
    const { vertices, attributes, triangleCount } = mesh.build();
    for (let corner = 0; corner < triangleCount * 3; corner++) {
      const triangle = Math.floor(corner / 3);
      const normal = unpackNormal(
        attributes[triangle * ATTRIBUTES_PER_TRIANGLE + (corner % 3)]
      );
      const place = Array.from(
        vertices.slice(corner * 4, corner * 4 + 3)
      ) as unknown as Vec3;
      expect(Math.abs(dot(normal, place))).toBeGreaterThan(0.99);
    }
  });
});

describe('packNormal', () => {
  it.each<Vec3>([
    [1, 0, 0],
    [0, -1, 0],
    [0, 0, -1],
    [-0.3, 0.5, -0.8],
    [0.2, 0.9, 0.4],
  ])('keeps the direction %p', (...direction) => {
    const normal = normalize(direction);
    expect(dot(unpackNormal(packNormal(normal)), normal)).toBeCloseTo(1, 4);
  });
});
