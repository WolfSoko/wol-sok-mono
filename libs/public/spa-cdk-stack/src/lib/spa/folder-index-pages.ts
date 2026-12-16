import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { servesFolderIndex } from './viewer-request';

const PAGE_FILE = 'index.html';

/**
 * The pages below a build output: every folder, at any depth, that holds an
 * `index.html` (`career`, `blog/<slug>`), as its path from the root with `/`
 * between the segments. The root's own `index.html` is not listed. Links are
 * not followed.
 */
export function folderIndexPages(root: string, prefix = ''): string[] {
  const entries = readdirSync(join(root, prefix), { withFileTypes: true });
  const own =
    prefix &&
    entries.some((entry) => entry.isFile() && entry.name === PAGE_FILE)
      ? [prefix]
      : [];
  return [
    ...own,
    ...entries
      .filter((entry) => entry.isDirectory())
      .flatMap((entry) =>
        folderIndexPages(root, prefix ? `${prefix}/${entry.name}` : entry.name)
      ),
  ];
}

/**
 * The `index.html` of every page below the build output (`career/index.html`,
 * `blog/post/index.html`), relative to it. The root's own is not listed.
 */
export function folderIndexFiles(buildOutputPath: string): string[] {
  return folderIndexPages(buildOutputPath).map(indexFileOf);
}

/**
 * The `index.html` of every page below the build output, refusing a page
 * whose folder name holds a `.`: the viewer-request function resolves the
 * folder index only for a path without one in its last segment, so such a
 * page would deploy and never be reached.
 */
export function resolvableFolderIndexes(buildOutputPath: string): string[] {
  const pages = folderIndexPages(buildOutputPath);
  const unreachable = pages.find((page) => !servesFolderIndex(`/${page}`));
  if (unreachable !== undefined) {
    throw new Error(
      `The page "${unreachable}" has a "." in its folder name, so ` +
        `/${unreachable} would not be served from its index.html. Rename it.`
    );
  }
  return pages.map(indexFileOf);
}

function indexFileOf(page: string): string {
  return `${page}/${PAGE_FILE}`;
}
