import {
  BuilderId,
  leafLimitOf,
  NodeWidth,
  SIDE_IDS,
  SideId,
  Variant,
} from '../builders';
import { BOX_WORDS, LevelBoxes } from '../boxes/level-boxes';
import { CAMERA_FLOATS } from '../camera';
import { HIT_BYTES, HIT_WORDS } from '../hits';
import { SUM_FLOATS, SURFACE_FLOATS, surfaceFloats } from '../light/light';
import { EVENT, EVENT_WORDS, RayPick, RecordedWalk } from '../ray/ray-walk';
import { MATERIAL_LIST } from '../scene/materials';
import { FLOATS_PER_TRIANGLE, Mesh } from '../scene/mesh-builder';
import { Vec3 } from '../scene/vec3';

/** Mirrors `enum Builder` in native/tinybvh.cpp. */
const BUILDER_CODES: Readonly<Record<BuilderId, number>> = {
  midpoint: 0,
  binned: 1,
  sweep: 2,
  hploc: 3,
  bonsai: 4,
  optimized: 5,
  sbvh: 6,
};

interface LabExports {
  readonly memory: WebAssembly.Memory;
  readonly _initialize?: () => void;
  readonly lab_alloc: (bytes: number) => number;
  readonly lab_free: (pointer: number) => void;
  readonly lab_load: (triangles: number) => void;
  readonly lab_build: (
    side: number,
    count: number,
    builder: number,
    width: number,
    leafLimit: number
  ) => void;
  readonly lab_clear: (side: number) => void;
  readonly lab_nodes: (side: number) => number;
  readonly lab_node_bytes: (side: number) => number;
  readonly lab_node_count: (side: number) => number;
  readonly lab_slots: (side: number) => number;
  readonly lab_slot_count: (side: number) => number;
  readonly lab_sah_cost: (side: number) => number;
  readonly lab_depth: (side: number) => number;
  readonly lab_labels: (side: number, level: number, out: number) => void;
  readonly lab_boxes: (side: number, level: number, out: number) => number;
  readonly lab_light: (
    side: number,
    camera: number,
    light: number,
    surfaces: number,
    lamps: number,
    attributes: number,
    width: number,
    height: number,
    firstRow: number,
    endRow: number,
    sum: number
  ) => void;
  readonly lab_trace: (
    side: number,
    camera: number,
    width: number,
    height: number,
    firstRow: number,
    endRow: number,
    out: number
  ) => void;
  readonly lab_record: (
    side: number,
    camera: number,
    width: number,
    height: number,
    x: number,
    y: number,
    out: number
  ) => number;
  readonly lab_reference_distance: (
    side: number,
    origin: number,
    direction: number
  ) => number;
}

/** A built tree, copied out of the module's memory. */
export interface BvhTree {
  /** boxes per node, which says how `nodes` is laid out */
  readonly width: NodeWidth;
  /** TinyBVH's layout for that width, word by word */
  readonly nodes: Uint32Array<ArrayBuffer>;
  /** the triangle of each slot; leaves name ranges of slots */
  readonly slots: Uint32Array<ArrayBuffer>;
  readonly nodeCount: number;
  readonly sahCost: number;
  /** levels below the root */
  readonly depth: number;
  readonly buildMs: number;
}

/** TinyBVH in WebAssembly, holding one scene and a tree for each side. */
export class TinyBvh {
  private triangles: {
    pointer: number;
    attributes: number;
    count: number;
  } | null = null;
  /** all materials, then the lamps; they never change */
  private surfaces = 0;

  private constructor(private readonly lab: LabExports) {
    lab._initialize?.();
  }

  public static async create(
    source: BufferSource | Response | Promise<Response>
  ): Promise<TinyBvh> {
    const imports = systemCalls();
    const { instance } =
      source instanceof Promise ||
      (typeof Response !== 'undefined' && source instanceof Response)
        ? await WebAssembly.instantiate(
            await (await checked(source)).arrayBuffer(),
            imports
          )
        : await WebAssembly.instantiate(source as BufferSource, imports);
    return new TinyBvh(instance.exports as unknown as LabExports);
  }

  public load(mesh: Mesh): void {
    // frees the trees, which point into the triangles
    this.lab.lab_load(0);
    if (this.triangles) {
      this.lab.lab_free(this.triangles.pointer);
      this.lab.lab_free(this.triangles.attributes);
      this.triangles = null;
    }
    const pointer = this.allocate(mesh.vertices.byteLength);
    new Float32Array(this.lab.memory.buffer, pointer).set(mesh.vertices);
    const attributes = this.allocate(mesh.attributes.byteLength);
    new Uint32Array(this.lab.memory.buffer, attributes).set(mesh.attributes);
    this.lab.lab_load(pointer);
    this.triangles = { pointer, attributes, count: mesh.triangleCount };
  }

  /** Builds the tree of one side; the other side stays as it is. */
  public build(
    side: SideId,
    variant: Variant,
    now: () => number = () => performance.now()
  ): BvhTree {
    if (!this.triangles) {
      throw new Error('There is no scene to build a tree for.');
    }
    const { lab, triangles } = this;
    const index = SIDE_IDS.indexOf(side);
    const start = now();
    lab.lab_build(
      index,
      triangles.count,
      BUILDER_CODES[variant.builder],
      variant.width,
      leafLimitOf(variant)
    );
    const buildMs = now() - start;
    return {
      width: variant.width,
      nodes: this.copyWords(
        lab.lab_nodes(index),
        lab.lab_node_bytes(index) / 4
      ),
      slots: this.copyWords(lab.lab_slots(index), lab.lab_slot_count(index)),
      nodeCount: lab.lab_node_count(index),
      sahCost: lab.lab_sah_cost(index),
      depth: lab.lab_depth(index),
      buildMs,
    };
  }

  /** Frees the tree of one side. */
  public clear(side: SideId): void {
    this.lab.lab_clear(SIDE_IDS.indexOf(side));
  }

  /** For every slot, the box at `level` that holds it. */
  public labels(side: SideId, level: number): Uint32Array<ArrayBuffer> {
    const index = SIDE_IDS.indexOf(side);
    const count = this.lab.lab_slot_count(index);
    return this.withMemory(count * 4, (out) => {
      this.lab.lab_labels(index, level, out);
      return this.copyWords(out, count);
    });
  }

  /** The boxes at `level`; only their number when there are more than `most`. */
  public boxes(side: SideId, level: number, most: number): LevelBoxes {
    const index = SIDE_IDS.indexOf(side);
    const count = this.lab.lab_boxes(index, level, 0);
    if (count > most) {
      return { count, words: new Uint32Array() };
    }
    const words = this.withMemory(count * BOX_WORDS * 4, (out) => {
      this.lab.lab_boxes(index, level, out);
      return this.copyWords(out, count * BOX_WORDS);
    });
    return { count, words };
  }

  /** The hits of the rows from `firstRow` up to `endRow`, `HIT_WORDS` each. */
  public trace(
    side: SideId,
    camera: Float32Array,
    size: { readonly width: number; readonly height: number },
    firstRow: number,
    endRow: number
  ): Uint32Array<ArrayBuffer> {
    const pixels = size.width * (endRow - firstRow);
    return this.withFloats(camera.subarray(0, CAMERA_FLOATS), (view) =>
      this.withMemory(pixels * HIT_BYTES, (out) => {
        const { width, height } = size;
        this.lab.lab_trace(
          SIDE_IDS.indexOf(side),
          view,
          width,
          height,
          firstRow,
          endRow,
          out
        );
        return this.copyWords(out, pixels * HIT_WORDS);
      })
    );
  }

  /**
   * One pass of the full light for the rows from `firstRow` up to `endRow`,
   * `SUM_FLOATS` per pixel.
   */
  public light(
    side: SideId,
    camera: Float32Array,
    light: Float32Array,
    { width, height }: { readonly width: number; readonly height: number },
    firstRow: number,
    endRow: number
  ): Float32Array<ArrayBuffer> {
    const { triangles } = this;
    if (!triangles) {
      throw new Error('There is no scene to light.');
    }
    const surfaces = this.surfacesInMemory();
    const floats = width * (endRow - firstRow) * SUM_FLOATS;
    return this.withFloats(camera.subarray(0, CAMERA_FLOATS), (view) =>
      this.withFloats(light, (sky) =>
        this.withFloats(new Float32Array(floats), (sum) => {
          this.lab.lab_light(
            SIDE_IDS.indexOf(side),
            view,
            sky,
            surfaces,
            surfaces + MATERIAL_LIST.length * SURFACE_FLOATS * 4,
            triangles.attributes,
            width,
            height,
            firstRow,
            endRow,
            sum
          );
          return new Float32Array(this.copyWords(sum, floats).buffer);
        })
      )
    );
  }

  private surfacesInMemory(): number {
    if (this.surfaces === 0) {
      const floats = surfaceFloats();
      this.surfaces = this.allocate(floats.byteLength);
      new Float32Array(this.lab.memory.buffer, this.surfaces).set(floats);
    }
    return this.surfaces;
  }

  /** Everything that happens on the way of one pixel's ray, for `readWalk`. */
  public record(side: SideId, pick: RayPick): RecordedWalk {
    const { camera, width, height, x, y } = pick;
    const index = SIDE_IDS.indexOf(side);
    const events = this.withFloats(
      camera.subarray(0, CAMERA_FLOATS),
      (view) => {
        const follow = (out: number) =>
          this.lab.lab_record(index, view, width, height, x, y, out);
        // the first time only to count, so that no walk is too long
        const words = follow(0) * EVENT_WORDS;
        return this.withMemory(words * 4, (out) => {
          follow(out);
          return this.copyWords(out, words);
        });
      }
    );
    return { events, corners: this.cornersIn(events) };
  }

  /** The corners of every triangle tested in `events`, in their order. */
  private cornersIn(events: Uint32Array): Float32Array<ArrayBuffer> {
    const { buffer } = this.lab.memory;
    const vertices = new Float32Array(buffer, this.triangles?.pointer);
    const corners: number[] = [];
    for (let at = 0; at < events.length; at += EVENT_WORDS) {
      if (events[at] === EVENT.triangleTested) {
        for (let corner = 0; corner < 3; corner++) {
          const from = events[at + 1] * FLOATS_PER_TRIANGLE + corner * 4;
          corners.push(...vertices.subarray(from, from + 3));
        }
      }
    }
    return new Float32Array(corners);
  }

  /** TinyBVH's own closest hit: what the tracers are checked against. */
  public referenceDistance(
    side: SideId,
    origin: Vec3,
    direction: Vec3
  ): number {
    return this.withFloats(new Float32Array([...origin, ...direction]), (ray) =>
      this.lab.lab_reference_distance(SIDE_IDS.indexOf(side), ray, ray + 3 * 4)
    );
  }

  private allocate(bytes: number): number {
    const pointer = this.lab.lab_alloc(bytes);
    if (pointer === 0) {
      throw new Error('This scene needs more memory than the browser gives.');
    }
    return pointer;
  }

  private withMemory<T>(bytes: number, use: (pointer: number) => T): T {
    const pointer = this.allocate(bytes);
    try {
      return use(pointer);
    } finally {
      this.lab.lab_free(pointer);
    }
  }

  private withFloats<T>(values: Float32Array, use: (pointer: number) => T): T {
    return this.withMemory(values.byteLength, (pointer) => {
      new Float32Array(this.lab.memory.buffer, pointer).set(values);
      return use(pointer);
    });
  }

  /** A copy, since the module's memory moves when it grows. */
  private copyWords(pointer: number, count: number): Uint32Array<ArrayBuffer> {
    const copy = new Uint32Array(count);
    copy.set(new Uint32Array(this.lab.memory.buffer, pointer, count));
    return copy;
  }
}

async function checked(
  source: Response | Promise<Response>
): Promise<Response> {
  const response = await source;
  if (!response.ok) {
    throw new Error(`TinyBVH did not load (HTTP ${response.status}).`);
  }
  return response;
}

/** The module calls out only to report a fatal error before it stops. */
function systemCalls(): WebAssembly.Imports {
  return {
    env: { emscripten_notify_memory_growth: () => undefined },
    wasi_snapshot_preview1: {
      fd_close: () => 0,
      fd_seek: () => 0,
      fd_write: () => 0,
      proc_exit: () => {
        throw new Error('TinyBVH stopped with an error.');
      },
    },
  };
}
