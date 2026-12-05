import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  readRecentUploads,
  recordUpload,
  RECENT_UPLOADS_KEPT,
} from './recent-uploads.ts';

void describe('recent uploads (#3363)', () => {
  let dir = '';
  let file = '';

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'recent-uploads-'));
    file = join(dir, 'uploads.json');
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  void it('reads nothing before the first upload', () => {
    assert.deepEqual(readRecentUploads(file), []);
  });

  void it('reads back what a run uploaded, oldest first, each id once', () => {
    recordUpload(file, 'a');
    recordUpload(file, 'b');
    recordUpload(file, 'a');

    assert.deepEqual(readRecentUploads(file), ['b', 'a']);
  });

  void it(`keeps the last ${RECENT_UPLOADS_KEPT} ids`, () => {
    for (let i = 0; i <= RECENT_UPLOADS_KEPT; i++) {
      recordUpload(file, `id${i}`);
    }

    const ids = readRecentUploads(file);
    assert.equal(ids.length, RECENT_UPLOADS_KEPT);
    assert.equal(ids[0], 'id1');
    assert.equal(ids.at(-1), `id${RECENT_UPLOADS_KEPT}`);
  });

  void it('reads a damaged file as nothing and records over it', () => {
    writeFileSync(file, '{"not": "a list"');
    assert.deepEqual(readRecentUploads(file), []);

    recordUpload(file, 'c');
    assert.deepEqual(readRecentUploads(file), ['c']);
  });

  void it('reports a file it cannot write instead of throwing', () => {
    const unwritable = join(dir, 'missing-folder', 'uploads.json');

    assert.equal(recordUpload(unwritable, 'd'), false);
    assert.equal(recordUpload(file, 'd'), true);
  });

  void it('reads a list holding other things than ids as nothing', () => {
    writeFileSync(file, JSON.stringify(['ok', 3, null]));

    assert.deepEqual(readRecentUploads(file), []);
  });
});
