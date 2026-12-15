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

/** Nx's header pattern (`nx/src/command-line/release/utils/git.js`). */
const CONVENTIONAL_HEADER =
  /^(?<type>[^\s():!]+)(?:\s*\((?<scope>.+)\))?(?<breaking>!)?: (?<description>.+)$/u;

/**
 * The level a commit message asks for, as Nx reads it: a breaking change
 * (`!` after the type, or `BREAKING CHANGE:` in the body, even below a header
 * that is no Conventional Commit) is `major`, otherwise the type's level.
 *
 * @param {string} message the whole commit message
 * @returns {'major' | 'minor' | 'patch' | undefined}
 */
export function commitLevel(message) {
  const [header, ...body] = message.split('\n');
  const parsed = header.match(CONVENTIONAL_HEADER)?.groups;
  if (parsed?.breaking || body.join('\n').includes('BREAKING CHANGE:')) {
    return 'major';
  }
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
 * themselves. Nx relates them to every project, while a package's published
 * output does not change with them; a dependency change counts through the
 * package's own `package.json`. Where the selection cannot judge (inputs or
 * graph unreadable, a file deleted outside every project) the commit counts:
 * a needless patch costs less than a fix that never ships.
 *
 * @param {object} commit
 * @param {string[]} commit.packages the packages the selection kept
 * @param {string[]} commit.changedFiles as `selectReleaseAffected` takes them
 * @param {string[]} commit.deletedFiles
 * @param {string[]} [commit.ignoredFiles]
 * @param {(project: string) => Set<string> | undefined} commit.inputsOf
 * @param {Record<string, import('./release-affected.mjs').ProjectNode>} [commit.baseProjects]
 *   the graph at the commit's parent, where its deletions lay
 * @param {Record<string, import('./release-affected.mjs').ProjectNode>} [commit.headProjects]
 *   the graph at the commit, where the files it newly ignores lie
 * @returns {{ readers: string[], reasons: Record<string, string> }}
 */
export function readersOf({ packages, changedFiles, ...commit }) {
  const { selected, reasons } = selectReleaseAffected({
    ...commit,
    candidates: packages,
    changedFiles: changedFiles.filter((file) => !keepsNxVerdict(file)),
  });
  return { readers: selected, reasons };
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

/** One commit with the packages it counts for, its reasons on stderr. */
async function judgeCommit(commit, packages, inputsOf) {
  const message = await git(['log', '-1', '--format=%B', commit]);
  const title = `${commit.slice(0, 9)} ${message.split('\n')[0]}`;
  const level = commitLevel(message);
  if (!level) {
    console.error(`${title}: bumps nothing by its type`);
    return { level, readers: [] };
  }
  const parent = `${commit}~1`;
  const changes = await changesOf({
    base: parent,
    head: commit,
    target: 'build',
  });
  const { readers, reasons } = readersOf({
    packages,
    ...changes,
    inputsOf,
    baseProjects:
      changes.deletedFiles.length > 0 ? await readProjects(parent) : undefined,
    headProjects:
      changes.ignoredFiles.length > 0 ? await readProjects(commit) : undefined,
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
  const inputsOf = await readInputs(packages, 'build');
  const commits = [];
  for (const commit of await rangeCommits(base, head)) {
    commits.push(await judgeCommit(commit, packages, inputsOf));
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
