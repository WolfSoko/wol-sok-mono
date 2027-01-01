import { SideId, Variant } from '../builders';
import { LevelBoxes } from '../boxes/level-boxes';
import { OrbitCamera } from '../camera';
import { Aim, Ray } from '../ray/ray-view';
import { RayPick, RecordedWalk } from '../ray/ray-walk';
import { FrameSize } from '../renderer';
import { Mesh } from '../scene/mesh-builder';
import { SceneRequest } from '../scene/temple-scene';
import { BvhTree } from '../wasm/tinybvh';

/** What the page asks of the worker. */
export type WorkerTask =
  | { readonly kind: 'load'; readonly scene: SceneRequest }
  | {
      readonly kind: 'build';
      readonly side: SideId;
      readonly variant: Variant;
    }
  | { readonly kind: 'clear'; readonly side: SideId }
  | {
      readonly kind: 'labels';
      readonly side: SideId;
      readonly level: number;
    }
  | {
      /** only counted when there are more than `most` */
      readonly kind: 'boxes';
      readonly side: SideId;
      readonly level: number;
      readonly most: number;
    }
  | {
      readonly kind: 'record';
      readonly side: SideId;
      readonly pick: RayPick;
    }
  | {
      /** the best camera beside a ray, see `lookFromTheSide` */
      readonly kind: 'look';
      readonly aim: Aim;
      readonly current: OrbitCamera | null;
      readonly aspect: number;
    }
  | {
      /** out of whatever the camera was turned into, see `outOfTheWall` */
      readonly kind: 'free';
      readonly ray: Ray;
      readonly camera: OrbitCamera;
    }
  | ({
      readonly kind: 'trace';
      readonly side: SideId;
      readonly camera: Float32Array<ArrayBuffer>;
    } & FrameSize)
  | ({
      /** one pass of the full light */
      readonly kind: 'light';
      readonly side: SideId;
      readonly camera: Float32Array<ArrayBuffer>;
      readonly light: Float32Array<ArrayBuffer>;
    } & FrameSize);

export interface TaskResults {
  readonly load: Mesh;
  readonly build: BvhTree;
  readonly clear: null;
  readonly labels: Uint32Array<ArrayBuffer>;
  readonly boxes: LevelBoxes;
  readonly record: RecordedWalk;
  readonly look: OrbitCamera;
  readonly free: OrbitCamera | null;
  /** milliseconds of tracing */
  readonly trace: number;
  readonly light: number;
}

export type WorkerRequest =
  | { readonly kind: 'start'; readonly wasmUrl: string }
  | { readonly kind: 'cancel'; readonly id: number }
  | { readonly kind: 'task'; readonly id: number; readonly task: WorkerTask };

export type WorkerAnswer =
  | {
      readonly kind: 'rows';
      readonly id: number;
      readonly firstRow: number;
      /** words of a `HitImage`, or the floats of a `LitImage` */
      readonly rows: ArrayBuffer;
    }
  | {
      readonly kind: 'done';
      readonly id: number;
      readonly result: TaskResults[WorkerTask['kind']];
    }
  | { readonly kind: 'failed'; readonly id: number; readonly message: string };
