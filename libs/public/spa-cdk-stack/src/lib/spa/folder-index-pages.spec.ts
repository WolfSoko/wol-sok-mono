import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  folderIndexPages,
  resolvableFolderIndexes,
} from './folder-index-pages';

let root: string;

function file(path: string): void {
  mkdirSync(join(root, path, '..'), { recursive: true });
  writeFileSync(join(root, path), '');
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'spa-pages-'));
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('folderIndexPages', () => {
  it('lists every folder with an index.html, nested ones too', () => {
    file('index.html');
    file('career/index.html');
    file('blog/index.html');
    file('blog/bacteria-wars-turn-relay/index.html');
    file('blog/bacteria-wars-turn-relay/nat-walls.svg');
    file('media/font.woff2');

    expect(folderIndexPages(root).sort()).toEqual([
      'blog',
      'blog/bacteria-wars-turn-relay',
      'career',
    ]);
  });

  it('finds a page below a folder that is none', () => {
    file('docs/guide/index.html');

    expect(folderIndexPages(root)).toEqual(['docs/guide']);
  });
});

describe('resolvableFolderIndexes', () => {
  it('lists the index.html of each page whose folder name holds no dot', () => {
    file('index.html');
    file('career/index.html');
    file('blog/v1-2/index.html');

    expect(resolvableFolderIndexes(root).sort()).toEqual([
      'blog/v1-2/index.html',
      'career/index.html',
    ]);
  });

  it('refuses a page whose folder name holds a dot, as /v1.2 is not served from its index.html', () => {
    file('blog/v1.2/index.html');

    expect(() => resolvableFolderIndexes(root)).toThrow(/"blog\/v1\.2"/);
  });
});
