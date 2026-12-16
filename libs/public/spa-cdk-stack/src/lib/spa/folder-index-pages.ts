import {
  Dirent,
  readdirSync,
  readlinkSync,
  realpathSync,
  statSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { servesFolderIndex } from './viewer-request';

const PAGE_FILE = 'index.html';

/**
 * The pages below a build output: every folder, at any depth, that holds an
 * `index.html` (`career`, `blog/<slug>`), as its path from the root with `/`
 * between the segments. The root's own `index.html` is not listed.
 *
 * It walks the folder as `Source.asset` copies it (CDK's default
 * `SymlinkFollowMode.EXTERNAL`): a link pointing outside the build output is
 * followed, to a folder or to an `index.html`, one pointing inside it is not.
 */
export function folderIndexPages(root: string): string[] {
  const canonicalRoot = realPathOrSelf(root);
  const ancestors = new Set<string>();
  const walk = (folder: string, prefix: string): string[] => {
    const canonical = realPathOrSelf(folder);
    if (ancestors.has(canonical)) {
      return [];
    }
    ancestors.add(canonical);
    const pages: string[] = [];
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      const kind = kindOf(entry, path, canonicalRoot);
      if (kind === 'file' && entry.name === PAGE_FILE && prefix) {
        pages.unshift(prefix);
      } else if (kind === 'folder') {
        const target = entry.isSymbolicLink() ? linkTarget(path) : path;
        pages.push(
          ...walk(target, prefix ? `${prefix}/${entry.name}` : entry.name)
        );
      }
    }
    ancestors.delete(canonical);
    return pages;
  };
  return walk(root, '');
}

/** What CDK's asset copy takes an entry for, following external links only. */
function kindOf(
  entry: Dirent,
  path: string,
  canonicalRoot: string
): 'file' | 'folder' | undefined {
  if (!entry.isSymbolicLink()) {
    return entry.isDirectory() ? 'folder' : entry.isFile() ? 'file' : undefined;
  }
  const target = linkTarget(path);
  if (target === canonicalRoot || target.startsWith(canonicalRoot + sep)) {
    return undefined;
  }
  const stats = statSync(target, { throwIfNoEntry: false });
  return stats?.isDirectory() ? 'folder' : stats?.isFile() ? 'file' : undefined;
}

/** A link's target as CDK resolves it: its folder canonical, its name kept. */
function linkTarget(link: string): string {
  const target = readlinkSync(link);
  const resolved = isAbsolute(target)
    ? resolve(target)
    : resolve(dirname(link), target);
  return join(realPathOrSelf(dirname(resolved)), basename(resolved));
}

function realPathOrSelf(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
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
