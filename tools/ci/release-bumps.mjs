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
 * @param {object} commit
 * @param {string[]} commit.packages the packages the selection kept
 * @param {string[]} commit.changedFiles the files it changed, by their path
 *   at the range's head (`headPaths`), where the inputs are read
 * @param {string[]} commit.deletedFiles
 * @param {string[]} [commit.ignoredFiles] newly ignored by a `.gitignore`
 *   change
 * @param {(project: string) => Set<string> | undefined} commit.inputsOf
 * @param {Record<string, import('./release-affected.mjs').ProjectNode>} [commit.parentProjects]
 *   the graph at the commit's parent, where its deletions lay
 * @param {Record<string, import('./release-affected.mjs').ProjectNode>} [commit.commitProjects]
 *   the graph at the commit, where the files it newly ignores lie
 * @returns {{ readers: string[], reasons: Record<string, string> }}
 */
export function readersOf({
  packages,
  changedFiles,
  deletedFiles,
  ignoredFiles = [],
  inputsOf,
  parentProjects,
  commitProjects,
}) {
  const counted = (files) => files.filter((file) => !keepsNxVerdict(file));
  const { selected, reasons } = selectReleaseAffected({
    candidates: packages,
    changedFiles: counted(changedFiles),
    deletedFiles: counted(deletedFiles),
    ignoredFiles: counted(ignoredFiles),
    inputsOf,
    baseProjects: parentProjects,
    headProjects: commitProjects,
  });
  return { readers: selected, reasons };
}

/**
 * A commit's changed files by their path at the range's head, where the
 * packages' inputs are read: a file a later commit of the range moved counts
 * at its new path, so a fix travels with it into whichever package ships it
 * now; a file a later commit deleted ships nowhere and counts for nothing.
 *
 * @param {string[]} files the files the commit changed, at the commit
 * @param {Set<string>} headFiles the files of the range's head
 * @param {Map<string, string>} renames new path by old path, from the commit
 *   to the range's head
 * @returns {string[]}
 */
export function headPaths(files, headFiles, renames) {
  return files.flatMap((file) => {
    if (headFiles.has(file)) return [file];
    const moved = renames.get(file);
    return moved && headFiles.has(moved) ? [moved] : [];
  });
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

/** New path by old path of every file Git sees renamed from `from` to `to`. */
async function renamesBetween(from, to) {
  const fields = (
    await git([
      'diff',
      '-z',
      '-M',
      '--name-status',
      '--diff-filter=R',
      from,
      to,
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

/** One commit with the packages it counts for, its reasons on stderr. */
async function judgeCommit(commit, { packages, inputsOf, head, headFiles }) {
  const message = await git(['log', '-1', '--format=%B', commit]);
  const title = `${commit.slice(0, 9)} ${message.split('\n')[0]}`;
  const level = commitLevel(message);
  if (!level) {
    console.error(`${title}: bumps nothing by its type`);
    return { level, readers: [] };
  }
  const parent = `${commit}~1`;
  const { changedFiles, deletedFiles, ignoredFiles } = await changesOf({
    base: parent,
    head: commit,
    target: 'build',
  });
  const gone = changedFiles.some((file) => !headFiles.has(file));
  const { readers, reasons } = readersOf({
    packages,
    changedFiles: headPaths(
      changedFiles,
      headFiles,
      gone ? await renamesBetween(commit, head) : new Map()
    ),
    deletedFiles,
    ignoredFiles,
    inputsOf,
    parentProjects:
      deletedFiles.length > 0 ? await readProjects(parent) : undefined,
    commitProjects:
      ignoredFiles.length > 0 ? await readProjects(commit) : undefined,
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
  const range = {
    packages,
    inputsOf: await readInputs(packages, 'build'),
    head,
    headFiles: await filesAt(head),
  };
  const commits = [];
  for (const commit of await rangeCommits(base, head)) {
    commits.push(await judgeCommit(commit, range));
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
