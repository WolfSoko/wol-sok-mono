import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  assertPagesResolvable,
  folderIndexPages,
  pageIndexFile,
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

  describe('links, followed as Source.asset copies them', () => {
    let outside: string;

    beforeEach(() => {
      outside = mkdtempSync(join(tmpdir(), 'spa-outside-'));
      mkdirSync(join(outside, 'guide'));
      writeFileSync(join(outside, 'guide', 'index.html'), '');
      writeFileSync(join(outside, 'page.html'), '');
    });

    afterEach(() => rmSync(outside, { recursive: true, force: true }));

    it('follows a link to a folder outside the build output', () => {
      symlinkSync(outside, join(root, 'docs'));

      expect(folderIndexPages(root)).toEqual(['docs/guide']);
    });

    it('follows a link named index.html to a file outside the build output', () => {
      mkdirSync(join(root, 'about'));
      symlinkSync(
        join(outside, 'page.html'),
        join(root, 'about', 'index.html')
      );

      expect(folderIndexPages(root)).toEqual(['about']);
    });

    it('does not follow a link inside the build output', () => {
      file('career/index.html');
      symlinkSync(join(root, 'career'), join(root, 'jobs'));

      expect(folderIndexPages(root)).toEqual(['career']);
    });
  });
});

describe('pageIndexFile', () => {
  it('names the index.html of a page', () => {
    expect(pageIndexFile('blog/post')).toBe('blog/post/index.html');
  });
});

describe('assertPagesResolvable', () => {
  it('accepts pages whose folder names hold no dot', () => {
    expect(() => assertPagesResolvable(['career', 'blog/v1-2'])).not.toThrow();
  });

  it('refuses a page whose folder name holds a dot, as /v1.2 is not served from its index.html', () => {
    expect(() => assertPagesResolvable(['career', 'blog/v1.2'])).toThrow(
      /"blog\/v1\.2"/
    );
  });
});
