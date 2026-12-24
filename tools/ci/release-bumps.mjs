// Derives each published package's version bump from the release range
// (#3421): only the commits of the range count, and a commit counts for a
// package only when it changes a file the package's `build` reads, judged as
// `release-affected.mjs` judges the range. `nx release version` alone takes
// every commit since the package's own tag, and counts a `fix` or `feat`
// touching a root file Nx relates to every project (`tsconfig.base.json`,
// `nx.json`, the lockfile) as a patch of every package.
//
//   node tools/ci/release-bumps.mjs --base=<ref> --head=<ref> \
//     --projects=<project,...>
//
// Prints `<project>:<level>` a line for each package that gets a bump; why
// each commit counts for a package or none goes to stderr.

import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { parseArgs, promisify } from 'node:util';

import {
  changesOf,
  keepsNxVerdict,
  ownerRoot,
  readInputs,
  readProjects,
  selectReleaseAffected,
} from './release-affected.mjs';

/**
 * The level of each conventional type that bumps, as Nx 23's default
 * `conventionalCommits` types give it; every other type bumps nothing
 * (`perf` included). The spec compares it with Nx's own table.
 */
export const TYPE_LEVELS = { feat: 'minor', fix: 'patch' };

const LEVELS = ['patch', 'minor', 'major'];

/** Nx's patterns (`nx/src/command-line/release/utils/git.js`). */
const REVERTED_COMMIT = /This reverts commit [\da-f]{40}./;
const CONVENTIONAL_HEADER =
  /^(?<type>[^\s():!]+)(?:\s*\((?<scope>.+)\))?(?<breaking>!)?: (?<description>.+)$/u;

/**
 * The level a commit message asks for, as Nx reads it: a breaking change
 * (`!` after the type, or `BREAKING CHANGE:` in the body, even below a header
 * that is no Conventional Commit) is `major`, a revert (its body names the
 * reverted commit) nothing, otherwise the type's level. Unlike Nx's
 * `useCommitScope`, the scope never caps the level at a patch: a commit
 * counts for a package by the files it changes, whatever its scope names.
 *
 * @param {string} message the whole commit message
 * @returns {'major' | 'minor' | 'patch' | undefined}
 */
export function commitLevel(message) {
  const [header, ...body] = message.split('\n');
  const parsed = header.match(CONVENTIONAL_HEADER)?.groups;
  const text = body.join('\n');
  if (parsed?.breaking || text.includes('BREAKING CHANGE:')) return 'major';
  if (REVERTED_COMMIT.test(text)) return undefined;
  return parsed && Object.hasOwn(TYPE_LEVELS, parsed.type)
    ? TYPE_LEVELS[parsed.type]
    : undefined;
}

/**
 * Each package's bump: the highest level among the commits that count for
 * it. A package no such commit counts for is left out.
 *
 * @param {{ level?: string, readers: string[] }[]} commits
 * @returns {Record<string, string>} level by package, sorted by package
 */
export function packageBumps(commits) {
  const bumps = {};
  for (const { level, readers } of commits) {
    if (!level) continue;
    for (const project of readers) {
      if (LEVELS.indexOf(level) > LEVELS.indexOf(bumps[project])) {
        bumps[project] = level;
      }
    }
  }
  return Object.fromEntries(
    Object.entries(bumps).sort(([a], [b]) => a.localeCompare(b))
  );
}

/**
 * The packages a commit counts for, with each package's reason: the
 * selection's own judgement of the commit's files (`selectReleaseAffected`),
 * except that the root files keeping Nx's verdict there never count by
 * themselves, changed or deleted. Nx relates them to every project, while a
 * package's published output does not change with them; a dependency change
 * counts through the package's own `package.json`. Where the selection cannot
 * judge (inputs or graph unreadable, a file deleted outside every project)
 * the commit counts: a needless patch costs less than a fix that never ships.
 *
 * A changed file Git follows to no path at the range's head (`lostFiles`:
 * deleted later, or folded into or split across other files) may still ship
 * in what replaced it, so it counts for the packages whose input globs match
 * its old path at the head; one outside every project there counts for
 * nothing.
 *
 * @param {object} commit
 * @param {string[]} commit.packages the packages the selection kept
 * @param {string[]} commit.changedFiles the files it changed, by their path
 *   at the range's head (`pathsAtHead`), where the inputs are read
 * @param {string[]} commit.deletedFiles
 * @param {string[]} [commit.lostFiles] changed, followed to no head path
 * @param {string[]} [commit.ignoredFiles] newly ignored by a `.gitignore`
 *   change
 * @param {(project: string) => Set<string> | undefined} commit.inputsOf
 * @param {Record<string, import('./release-affected.mjs').ProjectNode>} [commit.parentProjects]
 *   the graph at the commit's parent, where its deletions lay
 * @param {Record<string, import('./release-affected.mjs').ProjectNode>} [commit.headProjects]
 *   the graph at the range's head, where lost and ignored files are placed
 * @returns {{ readers: string[], reasons: Record<string, string> }}
 */
export function readersOf({
  packages,
  changedFiles,
  deletedFiles,
  lostFiles = [],
  ignoredFiles = [],
  inputsOf,
  parentProjects,
  headProjects,
}) {
  const counted = (files) => files.filter((file) => !keepsNxVerdict(file));
  const headRoots = Object.values(headProjects ?? {}).map(({ root }) => root);
  const placed = headProjects
    ? lostFiles.filter((file) => ownerRoot(file, headRoots))
    : lostFiles;
  const { selected, reasons } = selectReleaseAffected({
    candidates: packages,
    changedFiles: counted(changedFiles),
    deletedFiles: counted(deletedFiles),
    ignoredFiles: counted([...placed, ...ignoredFiles]),
    inputsOf,
    baseProjects: parentProjects,
    headProjects,
  });
  return { readers: selected, reasons };
}

/**
 * A commit's changed files by their path at the range's head, where the
 * packages' inputs are read, following each through the renames of every
 * later commit of the range in turn: a moved file counts at its new path, so
 * a fix travels with it into whichever package ships it now. Each step
 * compares neighbouring versions, so a move followed by a rewrite is still
 * found, and a new file at the old path is another file. A file followed to
 * no head path is lost (see `readersOf`).
 *
 * @param {string[]} files the files the commit changed, at the commit
 * @param {Map<string, string>[]} laterRenames new path by old path, one map
 *   for each later commit of the range, oldest first
 * @param {Set<string>} headFiles the files of the range's head
 * @returns {{ atHead: string[], lost: string[] }}
 */
export function pathsAtHead(files, laterRenames, headFiles) {
  const atHead = [];
  const lost = [];
  for (const file of files) {
    const path = laterRenames.reduce(
      (current, renames) => renames.get(current) ?? current,
      file
    );
    if (headFiles.has(path)) atHead.push(path);
    else lost.push(file);
  }
  return { atHead, lost };
}

// --- CLI --------------------------------------------------------------------

const ROOT = join(import.meta.dirname, '..', '..');
const execFileAsync = promisify(execFile);

function readOptions() {
  const { values } = parseArgs({
    options: {
      base: { type: 'string' },
      head: { type: 'string' },
      projects: { type: 'string' },
    },
  });
  if (!values.base || !values.head || values.projects === undefined) {
    throw new Error('--base, --head and --projects are required');
  }
  return {
    ...values,
    packages: values.projects.split(',').filter((project) => project !== ''),
  };
}

async function git(args) {
  const { stdout } = await execFileAsync('git', args, {
    cwd: ROOT,
    maxBuffer: 16 * 1024 * 1024,
  });
  return stdout;
}

/**
 * The commits of the range, oldest first. A merge commit carries no change
 * of its own: its branch's commits are in the range, each judged alone.
 */
async function rangeCommits(base, head) {
  const list = await git([
    'rev-list',
    '--no-merges',
    '--reverse',
    `${base}..${head}`,
  ]);
  return list.split('\n').filter((commit) => commit !== '');
}

/** The files of a ref's tree. */
async function filesAt(ref) {
  const list = await git(['ls-tree', '-r', '-z', '--name-only', ref]);
  return new Set(list.split('\0').filter((file) => file !== ''));
}

/**
 * New path by old path of every file Git sees renamed by one commit, with no
 * limit on rename detection, which Git otherwise skips on a large diff.
 */
async function renamesOf(commit) {
  const fields = (
    await git([
      'diff',
      '-z',
      '-M',
      '-l0',
      '--name-status',
      '--diff-filter=R',
      `${commit}~1`,
      commit,
    ])
  )
    .split('\0')
    .filter((field) => field !== '');
  const renames = new Map();
  for (let i = 0; i < fields.length; i += 3) {
    renames.set(fields[i + 1], fields[i + 2]);
  }
  return renames;
}

/**
 * The range's commits and what is read of them at most once: each commit's
 * renames, and the project graph at the head.
 */
function rangeReader({ commits, headFiles }) {
  const renames = new Map();
  let headProjects;
  return {
    commits,
    headFiles,
    async renamesAfter(commit) {
      const later = commits.slice(commits.indexOf(commit) + 1);
      for (const each of later) {
        if (!renames.has(each)) renames.set(each, await renamesOf(each));
      }
      return later.map((each) => renames.get(each));
    },
    async headProjects() {
      headProjects ??= await readProjects();
      return headProjects;
    },
  };
}

/**
 * One commit with its level and the files it is judged by, `undefined` where
 * its type bumps nothing.
 */
async function readCommit(commit, range) {
  const message = await git(['log', '-1', '--format=%B', commit]);
  const title = `${commit.slice(0, 9)} ${message.split('\n')[0]}`;
  const level = commitLevel(message);
  if (!level) {
    console.error(`${title}: bumps nothing by its type`);
    return undefined;
  }
  const parent = `${commit}~1`;
  const { changedFiles, deletedFiles, ignoredFiles } = await changesOf({
    base: parent,
    head: commit,
    target: 'build',
  });
  // Every changed file follows the later renames, also one whose old path a
  // later commit fills again with another file.
  const { atHead, lost } = pathsAtHead(
    changedFiles,
    await range.renamesAfter(commit),
    range.headFiles
  );
  for (const file of lost) {
    console.error(`${title}: ${file} is followed to no file at the head`);
  }
  return {
    title,
    level,
    parent,
    files: {
      changedFiles: atHead,
      deletedFiles,
      lostFiles: lost,
      ignoredFiles,
    },
  };
}

/** The packages a commit counts for, its reasons on stderr. */
async function judgeCommit(commit, { packages, inputsOf, range }) {
  const { title, level, parent, files } = commit;
  const { deletedFiles, lostFiles, ignoredFiles } = files;
  const { readers, reasons } = readersOf({
    ...files,
    packages,
    inputsOf,
    parentProjects:
      deletedFiles.length > 0 ? await readProjects(parent) : undefined,
    headProjects:
      deletedFiles.length + lostFiles.length + ignoredFiles.length > 0
        ? await range.headProjects()
        : undefined,
  });
  for (const project of packages) {
    const verdict = readers.includes(project) ? `${level} for` : 'nothing for';
    console.error(`${title}: ${verdict} ${project}: ${reasons[project]}`);
  }
  return { level, readers };
}

async function main() {
  const { base, head, packages } = readOptions();
  if (packages.length === 0) return;
  const range = rangeReader({
    commits: await rangeCommits(base, head),
    headFiles: await filesAt(head),
  });
  const bumping = [];
  for (const commit of range.commits) {
    const read = await readCommit(commit, range);
    if (read) bumping.push(read);
  }
  // Nx reads the inputs once, for the files of all commits together.
  const files = bumping.flatMap((commit) => Object.values(commit.files).flat());
  const inputsOf = await readInputs(packages, 'build', [...new Set(files)]);
  const commits = [];
  for (const commit of bumping) {
    commits.push(await judgeCommit(commit, { packages, inputsOf, range }));
  }
  const bumps = packageBumps(commits);
  for (const project of packages.filter((project) => !bumps[project])) {
    console.error(
      `no bump for ${project}: no feat, fix or breaking commit of ${base}..${head} changes a file its build reads`
    );
  }
  for (const [project, level] of Object.entries(bumps)) {
    console.log(`${project}:${level}`);
  }
}

if (import.meta.filename === process.argv[1]) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
