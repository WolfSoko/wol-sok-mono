import {
  Dirent,
  readdirSync,
  readlinkSync,
  realpathSync,
  Stats,
  statSync,
} from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { servesFolderIndex } from './viewer-request';

const PAGE_FILE = 'index.html';

/** An entry of the build output as CDK's asset copy takes it. */
interface CopiedEntry {
  /** What the copy finds there: the entry itself, or a followed link's target. */
  info: Dirent | Stats;
  /** Where the copy reads it from. */
  path: string;
}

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
      const copied = copiedEntry(
        entry,
        join(folder, entry.name),
        canonicalRoot
      );
      if (copied?.info.isFile() && entry.name === PAGE_FILE && prefix) {
        pages.push(prefix);
      } else if (copied?.info.isDirectory()) {
        const page = prefix ? `${prefix}/${entry.name}` : entry.name;
        pages.push(...walk(copied.path, page));
      }
    }
    ancestors.delete(canonical);
    return pages;
  };
  return walk(root, '');
}

/**
 * Throws for a page whose folder name holds a `.`: the viewer-request function
 * resolves the folder index only for a path without one in its last segment,
 * so such a page would deploy and never be reached.
 */
export function assertPagesResolvable(pages: string[]): void {
  const unreachable = pages.find((page) => !servesFolderIndex(`/${page}`));
  if (unreachable !== undefined) {
    throw new Error(
      `The page "${unreachable}" has a "." in its folder name, so ` +
        `/${unreachable} would not be served from its index.html. Rename it.`
    );
  }
}

/** The page's `index.html`, relative to the build output. */
export function pageIndexFile(page: string): string {
  return `${page}/${PAGE_FILE}`;
}

/** The entry as CDK's asset copy takes it, following external links only. */
function copiedEntry(
  entry: Dirent,
  path: string,
  canonicalRoot: string
): CopiedEntry | undefined {
  if (!entry.isSymbolicLink()) {
    return { info: entry, path };
  }
  const target = linkTarget(path);
  if (target === canonicalRoot || target.startsWith(canonicalRoot + sep)) {
    return undefined;
  }
  const info = statSync(target, { throwIfNoEntry: false });
  return info && { info, path: target };
}

/** A link's target as CDK resolves it: its folder canonical, its name kept. */
function linkTarget(link: string): string {
  const resolved = resolve(dirname(link), readlinkSync(link));
  return join(realPathOrSelf(dirname(resolved)), basename(resolved));
}

function realPathOrSelf(path: string): string {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
}
