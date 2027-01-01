import { TinyBvh } from '../wasm/tinybvh';
import { WorkerRequest } from './messages';
import { WorkerHost } from './worker-host';

const host = new WorkerHost(
  (answer, transfer) => postMessage(answer, { transfer }),
  (url) => TinyBvh.create(fetch(url))
);

addEventListener('message', ({ data }: MessageEvent<WorkerRequest>) =>
  host.handle(data)
);
