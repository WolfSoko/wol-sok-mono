import { Variant } from '../builders';
import { CAMERA_VIEWS, cameraFloats } from '../camera';
import { HIT_WORDS } from '../hits';
import { loadTinyBvh } from '../testing/load-tinybvh';
import { WorkerAnswer, WorkerRequest } from './messages';
import { WorkerClient, WorkerPort } from './worker-client';
import { WorkerHost } from './worker-host';

/** Client and host in one thread, joined as a `Worker` joins them. */
function connect(load: () => ReturnType<typeof loadTinyBvh> = loadTinyBvh) {
  const listeners: ((event: MessageEvent<WorkerAnswer>) => void)[] = [];
  const host = new WorkerHost(
    (data) =>
      listeners.forEach((listen) =>
        listen({ data } as MessageEvent<WorkerAnswer>)
      ),
    load
  );
  const port = {
    postMessage: (message: WorkerRequest) => host.handle(message),
    addEventListener: (type: string, listener: never) => {
      if (type === 'message') {
        listeners.push(listener);
      }
    },
    terminate: () => undefined,
  } as WorkerPort;
  return new WorkerClient(port, 'tinybvh.wasm');
}

const camera = cameraFloats(CAMERA_VIEWS[0].camera, 2);
const SBVH: Variant = { builder: 'sbvh', width: 2, leafLimit: 4 };
const size = { width: 40, height: 20 };

describe('the worker', () => {
  it('loads, builds and sends every row once, in order', async () => {
    const client = connect();
    await client.run({ kind: 'load', scene: { size: 'small', harp: false } })
      .result;
    const tree = await client.run({
      kind: 'build',
      side: 'a',
      variant: SBVH,
    }).result;
    expect(tree.nodeCount).toBeGreaterThan(1000);

    let next = 0;
    await client.run(
      { kind: 'trace', side: 'a', camera, ...size },
      (firstRow, rows) => {
        expect(firstRow).toBe(next);
        next += rows.length / HIT_WORDS / size.width;
      }
    ).result;
    expect(next).toBe(size.height);
  });

  it('stops a trace that is cancelled and goes on with the next task', async () => {
    const client = connect();
    await client.run({ kind: 'load', scene: { size: 'small', harp: false } })
      .result;
    await client.run({ kind: 'build', side: 'a', variant: SBVH }).result;
    let rows = 0;
    const trace = client.run(
      { kind: 'trace', side: 'a', camera, ...size },
      () => {
        rows++;
        trace.cancel();
      }
    );
    await trace.result;
    expect(rows).toBe(1);
    const labels = await client.run({ kind: 'labels', side: 'a', level: 0 })
      .result;
    expect(new Set(labels).size).toBe(1);
  });

  it('passes a failure on to the task, such as a missing module', async () => {
    const client = connect(() => Promise.reject(new Error('HTTP 404')));
    await expect(
      client.run({ kind: 'labels', side: 'a', level: 0 }).result
    ).rejects.toThrow('HTTP 404');
  });

  it('rejects what is open when the page closes', async () => {
    const client = connect();
    const open = client.run({
      kind: 'load',
      scene: { size: 'small', harp: false },
    }).result;
    client.destroy();
    await expect(open).rejects.toThrow('closed');
  });
});
