import { FrameSize } from '../renderer';
import { Vec3 } from '../scene/vec3';

/** The pixel whose ray is followed, with the camera it was seen through. */
export interface RayPick extends FrameSize {
  readonly camera: Float32Array<ArrayBuffer>;
  readonly x: number;
  readonly y: number;
}

export interface Box {
  readonly low: Vec3;
  readonly high: Vec3;
}

export interface TestedTriangle {
  readonly corners: readonly [Vec3, Vec3, Vec3];
  /** null for a miss */
  readonly distance: number | null;
}

/** One step: a node is read, its boxes tested, perhaps some triangles. */
export interface WalkStep {
  /** the node that is read */
  readonly node: Box;
  readonly hit: readonly Box[];
  readonly missed: readonly Box[];
  /** boxes hit in earlier steps and still to visit */
  readonly waiting: readonly Box[];
  readonly triangles: readonly TestedTriangle[];
  /** the nearest hit once the step is over, null without one */
  readonly nearest: number | null;
}

/** What `TinyBvh.record` gives: the events, and 9 floats per tested triangle. */
export interface RecordedWalk {
  readonly events: Uint32Array<ArrayBuffer>;
  readonly corners: Float32Array<ArrayBuffer>;
}

const FLOATS_PER_CORNER = 3;
const CORNERS = 3;

/** Words per event, and where each part stands: `Event` in native/tinybvh.cpp. */
export const EVENT_WORDS = 8;
export const EVENT = {
  nodeRead: 0,
  boxHit: 1,
  boxMissed: 2,
  leafOpened: 3,
  triangleTested: 4,
} as const;
/** what the walk writes as the distance of a miss */
const FAR = 1e30;

interface OpenStep {
  readonly node: Box | null;
  readonly hit: Box[];
  readonly missed: Box[];
  readonly waiting: readonly Box[];
  readonly triangles: TestedTriangle[];
  nearest: number | null;
}

/**
 * Turns the events of a walk into steps. A box that was hit waits until its
 * node is read or its leaf opened.
 */
export function readWalk({
  events: words,
  corners,
}: RecordedWalk): readonly WalkStep[] {
  const floats = new Float32Array(words.buffer, words.byteOffset, words.length);
  const waiting = new Map<number, Box>();
  const steps: OpenStep[] = [];
  let nearest: number | null = null;
  let tested = 0;
  for (let at = 0; at < words.length; at += EVENT_WORDS) {
    const id = words[at + 1];
    const step = steps[steps.length - 1];
    switch (words[at]) {
      case EVENT.nodeRead: {
        const node = waiting.get(id) ?? null;
        waiting.delete(id);
        steps.push({
          node,
          hit: [],
          missed: [],
          waiting: [...waiting.values()],
          triangles: [],
          nearest,
        });
        break;
      }
      case EVENT.boxHit: {
        const box = boxAt(floats, at);
        step.hit.push(box);
        waiting.set(id, box);
        break;
      }
      case EVENT.boxMissed:
        step.missed.push(boxAt(floats, at));
        break;
      case EVENT.leafOpened:
        waiting.delete(id);
        break;
      case EVENT.triangleTested: {
        const distance = floats[at + 2] < FAR ? floats[at + 2] : null;
        step.triangles.push({
          corners: cornersOf(corners, tested++),
          distance,
        });
        if (distance !== null && distance < (nearest ?? FAR)) {
          nearest = distance;
        }
        step.nearest = nearest;
      }
    }
  }
  return steps.map((step) => ({
    ...step,
    // no box was tested to reach the root: it is as large as its children
    node: step.node ?? around([...step.hit, ...step.missed]),
  }));
}

function cornersOf(
  corners: Float32Array,
  index: number
): readonly [Vec3, Vec3, Vec3] {
  const corner = (place: number): Vec3 => {
    const at = (index * CORNERS + place) * FLOATS_PER_CORNER;
    return [corners[at], corners[at + 1], corners[at + 2]];
  };
  return [corner(0), corner(1), corner(2)];
}

const boxAt = (floats: Float32Array, at: number): Box => ({
  low: [floats[at + 2], floats[at + 3], floats[at + 4]],
  high: [floats[at + 5], floats[at + 6], floats[at + 7]],
});

/** The smallest box around all of them. */
export function around(boxes: readonly Box[]): Box {
  const extreme = (
    side: keyof Box,
    pick: (...values: number[]) => number
  ): Vec3 => {
    const along = (axis: 0 | 1 | 2) =>
      pick(...boxes.map((box) => box[side][axis]));
    return [along(0), along(1), along(2)];
  };
  return { low: extreme('low', Math.min), high: extreme('high', Math.max) };
}
