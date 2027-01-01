import {
  TaskResults,
  WorkerAnswer,
  WorkerRequest,
  WorkerTask,
} from './messages';

/** The part of a `Worker` the client uses. */
export interface WorkerPort {
  postMessage(message: WorkerRequest): void;
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<WorkerAnswer>) => void
  ): void;
  addEventListener(type: 'error', listener: (event: ErrorEvent) => void): void;
  terminate(): void;
}

/** A task failed in the worker, or the worker itself did. */
export class WorkerError extends Error {}

type RowsListener = (firstRow: number, rows: ArrayBuffer) => void;

interface Pending {
  readonly resolve: (result: never) => void;
  readonly reject: (error: Error) => void;
  readonly rows?: RowsListener;
}

/** The page's side: each task is a promise. */
export class WorkerClient {
  private lastId = 0;
  private readonly pending = new Map<number, Pending>();
  private broken: Error | null = null;

  public constructor(
    private readonly port: WorkerPort,
    wasmUrl: string
  ) {
    port.addEventListener('message', ({ data }) => this.receive(data));
    port.addEventListener('error', (event) =>
      this.fail(new WorkerError(event.message || 'The worker did not start.'))
    );
    port.postMessage({ kind: 'start', wasmUrl });
  }

  public run<T extends WorkerTask>(
    task: T,
    rows?: RowsListener
  ): { readonly result: Promise<TaskResults[T['kind']]>; cancel(): void } {
    const id = ++this.lastId;
    const result = new Promise<TaskResults[T['kind']]>((resolve, reject) => {
      if (this.broken) {
        reject(this.broken);
        return;
      }
      this.pending.set(id, { resolve, reject, rows });
      this.port.postMessage({ kind: 'task', id, task });
    });
    return {
      result,
      cancel: () => this.port.postMessage({ kind: 'cancel', id }),
    };
  }

  public destroy(): void {
    this.port.terminate();
    this.fail(new WorkerError('The playground was closed.'));
  }

  private receive(answer: WorkerAnswer): void {
    const pending = this.pending.get(answer.id);
    if (!pending) {
      return;
    }
    if (answer.kind === 'rows') {
      pending.rows?.(answer.firstRow, answer.rows);
      return;
    }
    this.pending.delete(answer.id);
    if (answer.kind === 'done') {
      pending.resolve(answer.result as never);
    } else {
      pending.reject(new WorkerError(answer.message));
    }
  }

  private fail(error: Error): void {
    this.broken = error;
    for (const { reject } of this.pending.values()) {
      reject(error);
    }
    this.pending.clear();
  }
}
