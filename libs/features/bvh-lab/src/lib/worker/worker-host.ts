import { HitImage } from '../hits';
import { lookFromTheSide, outOfTheWall } from '../ray/ray-view';
import { FrameSize, PartSize } from '../renderer';
import { buildTempleScene } from '../scene/temple-scene';
import { TinyBvh } from '../wasm/tinybvh';
import {
  TaskResults,
  WorkerAnswer,
  WorkerRequest,
  WorkerTask,
} from './messages';

export type PostAnswer = (
  answer: WorkerAnswer,
  transfer: ArrayBuffer[]
) => void;

const FIRST_PART_ROWS = 8;

/** Lets waiting messages in, such as a cancel. */
const breathe = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve));

/** The worker's side: one task after the other, a trace in parts. */
export class WorkerHost {
  private bvh: Promise<TinyBvh> | null = null;
  private queue: Promise<void> = Promise.resolve();
  private readonly cancelled = new Set<number>();

  public constructor(
    private readonly post: PostAnswer,
    private readonly load: (url: string) => Promise<TinyBvh>
  ) {}

  public handle(request: WorkerRequest): void {
    switch (request.kind) {
      case 'start':
        this.bvh = this.load(request.wasmUrl);
        // a failure reaches the page with the first task
        this.bvh.catch(() => undefined);
        break;
      case 'cancel':
        this.cancelled.add(request.id);
        break;
      case 'task':
        this.queue = this.queue.then(() => this.run(request.id, request.task));
    }
  }

  private async run(id: number, task: WorkerTask): Promise<void> {
    try {
      const result = await this.perform(id, task);
      this.post({ kind: 'done', id, result }, buffersOf(result));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.post({ kind: 'failed', id, message }, []);
    } finally {
      this.cancelled.delete(id);
    }
  }

  private async perform(
    id: number,
    task: WorkerTask
  ): Promise<TaskResults[WorkerTask['kind']]> {
    if (!this.bvh) {
      throw new Error('The worker was not started.');
    }
    const bvh = await this.bvh;
    switch (task.kind) {
      case 'load': {
        const mesh = buildTempleScene(task.scene);
        bvh.load(mesh);
        return mesh;
      }
      case 'build':
        return bvh.build(task.side, task.variant);
      case 'clear':
        bvh.clear(task.side);
        return null;
      case 'labels':
        return bvh.labels(task.side, task.level);
      case 'boxes':
        return bvh.boxes(task.side, task.level, task.most);
      case 'record':
        return bvh.record(task.side, task.pick);
      case 'look':
        return lookFromTheSide(
          task.aim,
          task.current,
          task.aspect,
          pictureOf(bvh)
        );
      case 'free':
        return outOfTheWall(task.ray, task.camera, pictureOf(bvh));
      case 'trace':
        return this.inParts(
          id,
          task,
          (row, end) => bvh.trace(task.side, task.camera, task, row, end).buffer
        );
      case 'light':
        return this.inParts(
          id,
          task,
          (row, end) =>
            bvh.light(task.side, task.camera, task.light, task, row, end).buffer
        );
    }
  }

  /** Posts the rows of a picture bit by bit; gives the time they took. */
  private async inParts(
    id: number,
    { height }: FrameSize,
    rowsOf: (row: number, end: number) => ArrayBuffer
  ): Promise<number> {
    const part = new PartSize(FIRST_PART_ROWS);
    let spent = 0;
    for (let row = 0; row < height;) {
      await breathe();
      if (this.cancelled.has(id)) {
        break;
      }
      const end = Math.min(height, row + part.amount);
      const start = performance.now();
      const rows = rowsOf(row, end);
      const ms = performance.now() - start;
      spent += ms;
      this.post({ kind: 'rows', id, firstRow: row, rows }, [rows]);
      part.adjust(end - row, ms);
      row = end;
    }
    return spent;
  }
}

/** What a camera would see through the tree of side A, which is always there. */
const pictureOf =
  (bvh: TinyBvh) =>
  (camera: Float32Array<ArrayBuffer>, size: FrameSize): HitImage =>
    new HitImage(
      size.width,
      size.height,
      bvh.trace('a', camera, size, 0, size.height)
    );

/** Everything big is handed over, not copied. */
function buffersOf(result: TaskResults[WorkerTask['kind']]): ArrayBuffer[] {
  if (typeof result === 'number' || result === null) {
    return [];
  }
  if (result instanceof Uint32Array) {
    return [result.buffer];
  }
  if ('words' in result) {
    return [result.words.buffer];
  }
  if ('events' in result) {
    return [result.events.buffer, result.corners.buffer];
  }
  if ('target' in result) {
    return [];
  }
  return 'nodes' in result
    ? [result.nodes.buffer, result.slots.buffer]
    : [result.vertices.buffer, result.attributes.buffer];
}
