import { wasm } from '../../native/manifest.json';
import { BvhLab, BvhLabOptions } from './bvh-lab';
import { CpuRenderer } from './cpu-renderer';
import { WebGpuRenderer } from './webgpu/webgpu-renderer';
import { startWorker } from './worker/start-worker';
import { WorkerClient } from './worker/worker-client';

export interface CreateBvhLabOptions extends Omit<
  BvhLabOptions,
  'startWorker' | 'renderers'
> {
  /** puts a new canvas on the stage in place of the last one */
  readonly newCanvas: () => HTMLCanvasElement;
}

/** Where the app serves native/tinybvh.wasm and its licences. */
const ASSET_FOLDER = 'tinybvh';
export const LICENSES_URL = `${ASSET_FOLDER}/LICENSES.txt`;
const VERSION_LENGTH = 12;

/**
 * Absolute, since the worker resolves against its own script. The file keeps
 * its name, so its hash in the query keeps a cached older one from a new page.
 */
const wasmUrl = (): string =>
  new URL(
    `${ASSET_FOLDER}/tinybvh.wasm?v=${wasm.sha256.slice(0, VERSION_LENGTH)}`,
    document.baseURI
  ).href;

/** The playground with its worker, on WebGPU or else on the CPU. */
export function createBvhLab({
  newCanvas,
  ...options
}: CreateBvhLabOptions): BvhLab {
  return new BvhLab({
    ...options,
    startWorker: () => new WorkerClient(startWorker(), wasmUrl()),
    renderers: {
      webgpu: (onLost) => WebGpuRenderer.create(newCanvas(), onLost),
      cpu: async (_onLost, worker) => new CpuRenderer(newCanvas(), worker),
    },
  });
}
