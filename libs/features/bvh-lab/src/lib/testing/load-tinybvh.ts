import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TinyBvh } from '../wasm/tinybvh';

/** The committed module, as the page loads it. */
export const loadTinyBvh = (): Promise<TinyBvh> =>
  TinyBvh.create(
    new Uint8Array(
      readFileSync(join(__dirname, '../../../native/tinybvh.wasm'))
    )
  );
