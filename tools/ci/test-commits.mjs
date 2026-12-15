// Synthetic commits for the workspace tests of the release scripts: written
// to the object store on top of a commit, never checked out, so a test can
// run a script on a range without touching the checkout or its index.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');

/** A git command in the workspace as the tests' own author, its stdout. */
export function git(args, input, env = {}) {
  return execFileSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    input,
    env: {
      ...process.env,
      ...env,
      GIT_AUTHOR_NAME: 'release test',
      GIT_AUTHOR_EMAIL: 'release-test@localhost',
      GIT_COMMITTER_NAME: 'release test',
      GIT_COMMITTER_EMAIL: 'release-test@localhost',
      // A worktree needs the paths only: never fetch Git LFS content.
      GIT_LFS_SKIP_SMUDGE: '1',
    },
    stdio: ['pipe', 'pipe', 'pipe'],
    // The lockfile alone is several megabytes.
    maxBuffer: 64 * 1024 * 1024,
  });
}

/**
 * A commit on top of `parent` whose tree differs from the parent's only in
 * what `change` does to a scratch index of it.
 *
 * @param {string} parent
 * @param {string} message
 * @param {(env: Record<string, string>) => void} change
 */
function commitOnIndex(parent, message, change) {
  const scratch = mkdtempSync(join(tmpdir(), 'release-test-index-'));
  const env = { GIT_INDEX_FILE: join(scratch, 'index') };
  try {
    git(['read-tree', parent], undefined, env);
    change(env);
    const tree = git(['write-tree'], undefined, env).trim();
    return git([
      'commit-tree',
      '--no-gpg-sign',
      tree,
      '-p',
      parent,
      '-m',
      message,
    ]).trim();
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * A commit on top of `parent` that writes each file of `files` with its new
 * content, and changes nothing else.
 *
 * @param {Record<string, string>} files content by workspace-relative path
 * @param {string} message the commit message
 * @param {string} [parent]
 */
export function commitChanging(files, message, parent = 'HEAD') {
  return commitOnIndex(parent, message, (env) => {
    for (const [file, content] of Object.entries(files)) {
      const blob = git(['hash-object', '-w', '--stdin'], content).trim();
      git(
        ['update-index', '--add', '--cacheinfo', `100644,${blob},${file}`],
        undefined,
        env
      );
    }
  });
}

/** A commit on top of `parent` whose tree lacks the folder `dir`. */
export function commitRemoving(dir, parent = 'HEAD') {
  return commitOnIndex(parent, `test: remove ${dir}`, (env) => {
    git(['rm', '-r', '-q', '--cached', dir], undefined, env);
  });
}

/** A file's content at a commit. */
export function textAt(ref, file) {
  return git(['show', `${ref}:${file}`]);
}
