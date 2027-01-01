import { cutAtCamera, Place } from '../ray/ray-view';
import { FrameSize } from '../renderer';
import { dot, sub, Vec3 } from '../scene/vec3';

/** How far away the surface at that place of the picture is, 0–1. */
export type DepthAt = (x: number, y: number) => number;

/** A part of a line in the picture that is hidden all along, or not at all. */
export interface Piece {
  readonly from: Place;
  readonly to: Place;
  readonly hidden: boolean;
}

/** A box lies close around its triangles: its lines must not sink into them. */
const SHARE = 1.005;
const GAP = 0.02;

/**
 * The part of a line inside the picture, in pieces that are before or behind
 * the scene. Without `depthAt` nothing hides it. `step` is the distance, in
 * pixels, between two looks at the depth.
 */
export function piecesOf(
  camera: Float32Array,
  from: Vec3,
  to: Vec3,
  size: FrameSize,
  step: number,
  depthAt: DepthAt | null
): readonly Piece[] {
  const line = cutAtCamera(camera, from, to);
  if (!line) {
    return [];
  }
  const view = new View(camera);
  const a = view.see(line[0]);
  const b = view.see(line[1]);
  const inside = insidePicture(a, b);
  if (!inside) {
    return [];
  }
  const [start, end] = inside;
  const placeAt = (part: number): Place => ({
    x: a.x + (b.x - a.x) * part,
    y: a.y + (b.y - a.y) * part,
  });
  if (!depthAt) {
    return [{ from: placeAt(start), to: placeAt(end), hidden: false }];
  }
  const pixels =
    Math.hypot((b.x - a.x) * size.width, (b.y - a.y) * size.height) *
    (end - start);
  const count = Math.max(1, Math.ceil(pixels / step));
  const partOf = (index: number): number =>
    start + ((end - start) * index) / count;
  const hiddenAt = (part: number): boolean => {
    const { x, y } = placeAt(part);
    // in the picture not the depth itself but one over it grows evenly
    const depth = 1 / ((1 - part) / a.depth + part / b.depth);
    return depth * view.stretch(x, y) > depthAt(x, y) * SHARE + GAP;
  };
  const pieces: Piece[] = [];
  let first = 0;
  let hidden = hiddenAt(partOf(0.5));
  for (let index = 1; index <= count; index++) {
    const next = index < count && hiddenAt(partOf(index + 0.5));
    if (index === count || next !== hidden) {
      pieces.push({
        from: placeAt(partOf(first)),
        to: placeAt(partOf(index)),
        hidden,
      });
      first = index;
      hidden = next;
    }
  }
  return pieces;
}

interface Seen extends Place {
  /** along the way the camera looks */
  readonly depth: number;
}

/** The camera's axes, see `cameraFloats`. */
class View {
  private readonly eye = this.axis(0);
  private readonly forward = this.axis(3);
  private readonly right = this.axis(6);
  private readonly up = this.axis(9);
  private readonly width = dot(this.right, this.right);
  private readonly height = dot(this.up, this.up);

  public constructor(private readonly camera: Float32Array) {}

  /** A point before the camera. */
  public see(point: Vec3): Seen {
    const way = sub(point, this.eye);
    const depth = dot(way, this.forward);
    return {
      x: (dot(way, this.right) / this.width / depth + 1) / 2,
      y: (1 - dot(way, this.up) / this.height / depth) / 2,
      depth,
    };
  }

  /** How much longer the ray to that place is than its depth. */
  public stretch(x: number, y: number): number {
    const across = 2 * x - 1;
    const upwards = 1 - 2 * y;
    return Math.sqrt(
      1 + across * across * this.width + upwards * upwards * this.height
    );
  }

  private axis(at: number): Vec3 {
    return [this.camera[at], this.camera[at + 1], this.camera[at + 2]];
  }
}

/** Where the line enters and leaves the picture, 0–1 along it. */
function insidePicture(a: Place, b: Place): readonly [number, number] | null {
  let start = 0;
  let end = 1;
  for (const axis of ['x', 'y'] as const) {
    const way = b[axis] - a[axis];
    if (way === 0) {
      if (a[axis] < 0 || a[axis] > 1) {
        return null;
      }
      continue;
    }
    const edges = [-a[axis] / way, (1 - a[axis]) / way];
    start = Math.max(start, Math.min(...edges));
    end = Math.min(end, Math.max(...edges));
  }
  return start < end ? [start, end] : null;
}
