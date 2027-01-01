import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const NATIVE = join(__dirname, '../../../native');
const sha256 = (name: string) =>
  createHash('sha256')
    .update(readFileSync(join(NATIVE, name)))
    .digest('hex');

describe('the committed tinybvh.wasm', () => {
  const manifest = JSON.parse(
    readFileSync(join(NATIVE, 'manifest.json'), 'utf8')
  );

  // a failure here: run `node tools/tinybvh/build-wasm.mjs`
  it('was built from the committed wrapper', () => {
    expect(sha256('tinybvh.cpp')).toBe(manifest.source.sha256);
  });

  it('is the file the build wrote', () => {
    expect(sha256('tinybvh.wasm')).toBe(manifest.wasm.sha256);
  });
});
