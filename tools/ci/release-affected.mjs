// Selects what a release deploys (#2888): the projects Nx calls affected whose
// task (`deploy`, or `build` for a published package) reads a changed file.
//
// Nx counts a project affected when a changed file is an input of any of its
// targets, so a lint-only root config (`.oxlintrc.json` for `lint`,
// `eslint.config.mjs` for `lint-templates`) made every app affected. Nx's list
// stays the start: it maps the lockfile, root `package.json`,
// `tsconfig.base.json` and `nx.json` to the projects they touch, which a file
// list cannot, so a change to one of them keeps its verdict. Nx also lists
// the root `.gitignore` among every task's inputs, so a change to it counts
// as the tracked files whose ignored state it flips: a newly ignored one as
// deleted, since Nx no longer sees it at the head (#3321). A deleted file
// counts for the project it lay in, its dependents and the candidates
// reading files of that project (#3054);
// one outside every project keeps Nx's verdict. The filter only drops a
// candidate whose task reads none of the changed files, and keeps every
// candidate where it cannot judge.
//
//   node tools/ci/release-affected.mjs --base=<ref> --head=<ref> \
//     --target=deploy [--exclude=<pattern>] [--projects=<pattern>]
//   node tools/ci/release-affected.mjs --files=<file,...> --target=deploy ...
//
// Prints the selected projects, one a line; why each candidate was kept or
// dropped goes to stderr.
import { execFile, spawn } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { parseArgs, promisify } from 'node:util';

const TSCONFIG_BASE = 'tsconfig.base.json';
const GITIGNORE = '.gitignore';

/**
 * Root files that keep Nx's verdict: Nx resolves the lockfile and root
 * `package.json` to npm packages, not to files; `nx.json` configures every
 * task; and a root `tsconfig*.json` reaches a task through a project tsconfig
 * extending it, which no task declares. `tsconfig.base.json` reaches here
 * only where `tsconfigBaseChanges` could not narrow its change to files.
 */
export function keepsNxVerdict(file) {
  return (
    file === 'package.json' ||
    file === 'package-lock.json' ||
    file === 'nx.json' ||
    /^tsconfig(\.[^/]+)?\.json$/.test(file)
  );
}

/**
 * What a change to `tsconfig.base.json` touches. Nx hashes the file into
 * every task, but a change to `compilerOptions.paths` alone matters only
 * through the files its aliases point to: those of every alias added, removed
 * or retargeted, old and new, each normalised (`./libs/a/../b/x.ts` is
 * `libs/b/x.ts`) as Nx's inputs name it. Any other change touches the file
 * itself, as does one of a wildcard alias or target (holding a `*`), or a
 * target that is no file at the base or the head (a directory, which
 * TypeScript resolves to its `index.ts`, or a path outside the workspace):
 * none of them names an input file literally (#3041).
 *
 * @param {object} before the file's JSON at the base
 * @param {object} after the file's JSON at the head
 * @param {(path: string) => boolean} isFile whether a workspace-relative
 *   path is a file at the base or the head
 * @returns {string[]} the files that count as changed
 */
export function tsconfigBaseChanges(before, after, isFile) {
  const pathsBefore = before.compilerOptions?.paths ?? {};
  const pathsAfter = after.compilerOptions?.paths ?? {};
  if (!sameJson(withoutPaths(before), withoutPaths(after))) {
    return [TSCONFIG_BASE];
  }
  const aliases = new Set([
    ...Object.keys(pathsBefore),
    ...Object.keys(pathsAfter),
  ]);
  const changed = [...aliases].filter(
    (alias) => !sameJson(pathsBefore[alias], pathsAfter[alias])
  );
  const targets = changed.flatMap((alias) => [
    ...(pathsBefore[alias] ?? []),
    ...(pathsAfter[alias] ?? []),
  ]);
  if (changed.some(isWildcard) || targets.some(isWildcard)) {
    return [TSCONFIG_BASE];
  }
  const files = targets.map(normalisedTarget);
  if (!files.every(isFile)) {
    return [TSCONFIG_BASE];
  }
  return [...new Set(files)];
}

function normalisedTarget(target) {
  return posix.normalize(target.replace(/^\.\//, ''));
}

function isWildcard(aliasOrTarget) {
  return aliasOrTarget.includes('*');
}

function withoutPaths(tsconfig) {
  const { paths: _paths, ...compilerOptions } = tsconfig.compilerOptions ?? {};
  return { ...tsconfig, compilerOptions };
}

/**
 * What a change to the root `.gitignore` touches. Nx lists the file among
 * every task's inputs, but a task reads it only through the files it
 * ignores: Nx leaves an ignored file out of its inputs, and the asset copy of
 * `@nx/js` (`tsc`, `swc`, `esbuild`) skips it. So the change counts as the
 * files whose ignored state it flips, and one that flips none (a pattern for
 * an untracked folder) as nothing (#3321). A file it ignores is gone from
 * Nx's view at the head, where the inputs are read, so it counts as deleted;
 * a file it no longer ignores appears there, so it counts as changed.
 *
 * @param {string[]} ignoredBefore the head's files the base's patterns ignore
 * @param {string[]} ignoredAfter the head's files the head's patterns ignore
 * @returns {{ changedFiles: string[], deletedFiles: string[] }} each sorted
 */
export function gitignoreChanges(ignoredBefore, ignoredAfter) {
  const before = new Set(ignoredBefore);
  const after = new Set(ignoredAfter);
  return {
    changedFiles: [...before].filter((file) => !after.has(file)).sort(),
    deletedFiles: [...after].filter((file) => !before.has(file)).sort(),
  };
}

/**
 * Whether a project's `package.json` changed in its `version` only, as the
 * release commit bumps a published package. An app bundles the package's
 * sources through its path alias, so the bump changes nothing it deploys;
 * the npm leg still publishes the new version.
 */
export function isVersionBumpOnly(before, after) {
  return (
    before.version !== after.version &&
    sameJson(
      { ...before, version: undefined },
      { ...after, version: undefined }
    )
  );
}

function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The root of the project a file lies in: the longest project root holding
 * it up to a `/`. The root project (`.`) owns nothing, else every file would
 * have an owner.
 *
 * @param {string} file a path relative to the workspace root
 * @param {Iterable<string>} roots every project's root
 * @returns {string | undefined}
 */
export function ownerRoot(file, roots) {
  let owner;
  for (const root of roots) {
    if (root === '.' || !file.startsWith(`${root}/`)) continue;
    if (!owner || root.length > owner.length) owner = root;
  }
  return owner;
}

/**
 * @param {object} release
 * @param {string[]} release.candidates projects Nx calls affected
 * @param {string[]} release.changedFiles files changed and present at the head
 * @param {string[]} release.deletedFiles files gone at the head
 * @param {(project: string) => Set<string> | undefined} release.inputsOf the
 *   files the project's task and the tasks it depends on read, `undefined`
 *   where they could not be read
 * @param {Record<string, ProjectNode>} [release.projects] every project at
 *   the head, `undefined` where the graph could not be read; needed only with
 *   deleted files
 * @returns {{ selected: string[], reasons: Record<string, string> }}
 */
export function selectReleaseAffected({
  candidates,
  changedFiles,
  deletedFiles,
  inputsOf,
  projects,
}) {
  const deletions = placeDeletions(deletedFiles, projects);
  const nxVerdict = nxVerdictReason(changedFiles, deletions);
  const reaches = projects ? reachOf(projects) : () => false;
  const reasons = Object.fromEntries(
    candidates.map((project) => [
      project,
      nxVerdict ??
        inputReason(project, inputsOf(project), changedFiles, {
          deletions,
          reaches,
        }),
    ])
  );
  const selected = candidates.filter((project) => reasons[project] !== DROPPED);
  return { selected, reasons };
}

const DROPPED = 'reads none of the changed files';

/**
 * @typedef {object} ProjectNode
 * @property {string} root the project's root, `.` for the root project
 * @property {string[]} dependencies the projects it depends on directly
 */

/**
 * Each deleted file with the project it lay in (`owner`, its name, and
 * `root`): a deleted file is in no input set, but the owner, its dependents
 * and a task whose inputs reach into the owner would have read it. Both stay
 * `undefined` without the graph and for a deletion that removed a project.
 */
function placeDeletions(deletedFiles, projects) {
  const byRoot = new Map(
    Object.entries(projects ?? {}).map(([name, { root }]) => [root, name])
  );
  return deletedFiles.map((file) => {
    const root =
      projects && !removesProject(file)
        ? ownerRoot(file, byRoot.keys())
        : undefined;
    return { file, root, owner: root && byRoot.get(root) };
  });
}

/**
 * Whether a project is or depends on another, directly or not, as Nx counts
 * the dependents of a deleted file's project affected.
 */
function reachOf(projects) {
  const reached = new Map();
  const reach = (project) => {
    if (!reached.has(project)) {
      const seen = new Set([project]);
      const queue = [project];
      while (queue.length > 0) {
        for (const next of projects[queue.shift()]?.dependencies ?? []) {
          if (seen.has(next)) continue;
          seen.add(next);
          queue.push(next);
        }
      }
      reached.set(project, seen);
    }
    return reached.get(project);
  };
  return (project, owner) => reach(project).has(owner);
}

/**
 * Whether the deleted file was a project's configuration: the project is
 * gone at the head, so its files would fall to an enclosing project's root
 * (`tools/vite` to `tools`) that its readers need not read.
 */
function removesProject(file) {
  return file === 'project.json' || file.endsWith('/project.json');
}

function nxVerdictReason(changedFiles, deletions) {
  const rootFile = changedFiles.find(keepsNxVerdict);
  if (rootFile) return `Nx's verdict: ${rootFile} changed`;
  const unplaced = deletions.find(({ owner }) => !owner);
  if (unplaced) return `Nx's verdict: ${unplaced.file} was deleted`;
  return undefined;
}

function inputReason(project, inputs, changedFiles, { deletions, reaches }) {
  if (!inputs) return "Nx's verdict: its inputs could not be read";
  const read = changedFiles.find((file) => inputs.has(file));
  if (read) return `reads ${read}`;
  for (const { file, root, owner } of deletions) {
    if (!owner) continue;
    if (project === owner) return `${file} was deleted from it`;
    if (reaches(project, owner)) {
      return `depends on ${owner}, where ${file} was deleted`;
    }
    if (readsUnder(inputs, `${root}/`)) {
      return `reads ${root}/, where ${file} was deleted`;
    }
  }
  return DROPPED;
}

function readsUnder(inputs, prefix) {
  for (const file of inputs) if (file.startsWith(prefix)) return true;
  return false;
}

// --- CLI --------------------------------------------------------------------

const ROOT = join(import.meta.dirname, '..', '..');
const execFileAsync = promisify(execFile);
/** How many `nx show target inputs` run at once. */
const PARALLEL_READS = 4;

function readOptions() {
  const { values } = parseArgs({
    options: {
      base: { type: 'string' },
      head: { type: 'string' },
      files: { type: 'string' },
      target: { type: 'string' },
      exclude: { type: 'string' },
      projects: { type: 'string' },
    },
  });
  if (!values.target) throw new Error('--target is required');
  if (!values.files && !(values.base && values.head)) {
    throw new Error('--files or both --base and --head are required');
  }
  return values;
}

/**
 * Runs Nx with its stdout in a file: piped, `nx show` cuts it off at 64 KiB.
 */
export async function nxJson(args) {
  const dir = mkdtempSync(join(tmpdir(), 'release-affected-'));
  const file = join(dir, 'out.json');
  try {
    await runNx([...args, '--json'], file);
    return JSON.parse(readFileSync(file, 'utf8'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runNx(args, outFile) {
  const out = openSync(outFile, 'w');
  return new Promise((resolve, reject) => {
    const child = spawn('npx', ['nx', ...args], {
      cwd: ROOT,
      stdio: ['ignore', out, 'inherit'],
    });
    child.on('error', reject);
    child.on('close', (code) => {
      closeSync(out);
      if (code === 0) resolve();
      else reject(new Error(`nx ${args.join(' ')} exited with ${code}`));
    });
  });
}

/** The file list of `git diff`, NUL-separated so no path comes quoted. */
async function gitChanges(base, head) {
  const { stdout } = await execFileAsync(
    'git',
    ['diff', '-z', '--name-status', '--no-renames', base, head],
    { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }
  );
  const fields = stdout.split('\0').filter((field) => field !== '');
  const changes = [];
  for (let i = 0; i < fields.length; i += 2) {
    changes.push({ status: fields[i], file: fields[i + 1] });
  }
  return changes;
}

async function changesOf({ base, head, files, target }) {
  if (files) {
    const listed = files.split(',').filter((file) => file !== '');
    return {
      changedFiles: listed.filter((file) => existsSync(join(ROOT, file))),
      deletedFiles: listed.filter((file) => !existsSync(join(ROOT, file))),
    };
  }
  const changes = await gitChanges(base, head);
  const gitignore = changes.find(isModifiedGitignore);
  const modified = changes.filter(
    (change) => change.status !== 'D' && change !== gitignore
  );
  const flipped = gitignore
    ? await refineGitignore(base, head)
    : { changedFiles: [], deletedFiles: [] };
  return {
    changedFiles: [
      ...(
        await Promise.all(
          modified.map((change) => refineChange(change, { base, head, target }))
        )
      ).flat(),
      ...flipped.changedFiles,
    ],
    deletedFiles: [
      ...changes.filter(({ status }) => status === 'D').map(({ file }) => file),
      ...flipped.deletedFiles,
    ],
  };
}

function isModifiedGitignore({ status, file }) {
  return status === 'M' && file === GITIGNORE;
}

/**
 * A modified root `.gitignore` as the files whose ignored state it flips;
 * the file itself where Git cannot list them.
 */
async function refineGitignore(base, head) {
  try {
    const [ignoredBefore, ignoredAfter] = await ignoredByEachSide(base, head);
    return gitignoreChanges(ignoredBefore, ignoredAfter);
  } catch (error) {
    console.error(`${GITIGNORE}: counted as changed: ${error.message}`);
    return { changedFiles: [GITIGNORE], deletedFiles: [] };
  }
}

async function textAt(ref, file) {
  const { stdout } = await execFileAsync('git', ['show', `${ref}:${file}`], {
    cwd: ROOT,
    maxBuffer: 16 * 1024 * 1024,
  });
  return stdout;
}

async function jsonAt(ref, file) {
  return JSON.parse(await textAt(ref, file));
}

/** The files (blobs, never a directory) of a ref's tree. */
async function filesAt(ref) {
  const { stdout } = await execFileAsync(
    'git',
    ['ls-tree', '-r', '-z', '--name-only', ref],
    { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }
  );
  return new Set(stdout.split('\0').filter((path) => path !== ''));
}

/**
 * The files of the head's tree that the base's root `.gitignore` ignores, and
 * those the head's ignores, as Git matches them. The tree is read into an
 * index of its own, so the checkout and its index stay as they are.
 */
async function ignoredByEachSide(base, head) {
  const dir = mkdtempSync(join(tmpdir(), 'release-affected-gitignore-'));
  const env = { ...process.env, GIT_INDEX_FILE: join(dir, 'index') };
  try {
    await execFileAsync('git', ['read-tree', head], { cwd: ROOT, env });
    return await Promise.all(
      [base, head].map(async (ref, side) => {
        const patterns = join(dir, `gitignore-${side}`);
        writeFileSync(patterns, await textAt(ref, GITIGNORE));
        const { stdout } = await execFileAsync(
          'git',
          [
            'ls-files',
            '-z',
            '--cached',
            '--ignored',
            `--exclude-from=${patterns}`,
          ],
          { cwd: ROOT, env, maxBuffer: 64 * 1024 * 1024 }
        );
        return stdout.split('\0').filter((path) => path !== '');
      })
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * A changed file as the files that count, from both sides of the diff; the
 * file itself where either side can't be read as JSON.
 */
async function refineChange(change, refs) {
  try {
    return await refinedFiles(change, refs);
  } catch (error) {
    console.error(`${change.file}: counted as changed: ${error.message}`);
    return [change.file];
  }
}

async function refinedFiles({ status, file }, { base, head, target }) {
  if (status !== 'M') return [file];
  if (file === TSCONFIG_BASE) {
    const [before, after, filesBefore, filesAfter] = await Promise.all([
      jsonAt(base, file),
      jsonAt(head, file),
      filesAt(base),
      filesAt(head),
    ]);
    return tsconfigBaseChanges(
      before,
      after,
      (path) => filesBefore.has(path) || filesAfter.has(path)
    );
  }
  if (target === 'deploy' && file.endsWith('/package.json')) {
    const bumpOnly = isVersionBumpOnly(
      await jsonAt(base, file),
      await jsonAt(head, file)
    );
    return bumpOnly ? [] : [file];
  }
  return [file];
}

async function candidatesOf({ base, head, files, target, exclude, projects }) {
  const range = files
    ? [`--files=${files}`]
    : [`--base=${base}`, `--head=${head}`];
  const candidates = await nxJson([
    'show',
    'projects',
    '--affected',
    ...range,
    `--withTarget=${target}`,
    ...(exclude ? [`--exclude=${exclude}`] : []),
    ...(projects ? [`--projects=${projects}`] : []),
  ]);
  if (
    !Array.isArray(candidates) ||
    !candidates.every((project) => typeof project === 'string')
  ) {
    throw new Error('unexpected output of nx show projects');
  }
  return candidates;
}

/**
 * The tasks `<project>:<target>` runs, itself included, as `nx run --graph`
 * resolves its `dependsOn`: Nx folds no dependency's inputs into a task's,
 * so a deploy alone misses what the build it runs first reads.
 */
export async function tasksOf(project, target) {
  const dir = mkdtempSync(join(tmpdir(), 'release-affected-graph-'));
  const file = join(dir, 'graph.json');
  try {
    await runNx(
      [`run`, `${project}:${target}`, `--graph=${file}`],
      '/dev/null'
    );
    const tasks = Object.values(
      JSON.parse(readFileSync(file, 'utf8')).tasks.tasks
    );
    if (tasks.length === 0) throw new Error('empty task graph');
    return tasks.map(({ target: { project, target, configuration } }) => ({
      id: [project, target, configuration].filter(Boolean).join(':'),
      args: [
        'show',
        'target',
        'inputs',
        `${project}:${target}`,
        ...(configuration ? [`--configuration=${configuration}`] : []),
      ],
    }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function taskInputs(args) {
  const { files } = await nxJson(args);
  if (!Array.isArray(files)) {
    throw new Error('unexpected output of nx show target inputs');
  }
  return files;
}

/** Runs `work` on each item, at most `limit` at once. */
async function inPool(items, limit, work) {
  const queue = [...items];
  const workers = Array.from({ length: limit }, async () => {
    while (queue.length > 0) await work(queue.shift());
  });
  await Promise.all(workers);
}

/**
 * Reads the inputs of every candidate's task closure, each task once. A
 * candidate any of whose reads fails gets `undefined`, which keeps it.
 */
async function readInputs(candidates, target) {
  const closures = new Map();
  const failed = new Set();
  await inPool(candidates, PARALLEL_READS, async (project) => {
    try {
      closures.set(project, await tasksOf(project, target));
    } catch (error) {
      console.error(
        `${project}: could not read its ${target} tasks: ${error.message}`
      );
      failed.add(project);
    }
  });
  const tasks = new Map(
    [...closures.values()].flat().map((task) => [task.id, task])
  );
  const inputs = new Map();
  await inPool([...tasks.values()], PARALLEL_READS, async (task) => {
    try {
      inputs.set(task.id, await taskInputs(task.args));
    } catch (error) {
      console.error(`${task.id}: could not read its inputs: ${error.message}`);
    }
  });
  return (project) => {
    const closure = closures.get(project);
    if (failed.has(project) || closure.some(({ id }) => !inputs.has(id))) {
      return undefined;
    }
    return new Set(closure.flatMap(({ id }) => inputs.get(id)));
  };
}

/**
 * Every project's root and direct dependencies at the head, from the project
 * graph; `undefined` where it could not be read, which keeps Nx's verdict
 * for a deletion.
 */
async function readProjects() {
  const dir = mkdtempSync(join(tmpdir(), 'release-affected-projects-'));
  const file = join(dir, 'graph.json');
  try {
    await runNx(['graph', `--file=${file}`], '/dev/null');
    const { nodes, dependencies } = JSON.parse(
      readFileSync(file, 'utf8')
    ).graph;
    return Object.fromEntries(
      Object.entries(nodes).map(([name, { data }]) => [
        name,
        {
          root: data.root,
          dependencies: (dependencies[name] ?? []).map(({ target }) => target),
        },
      ])
    );
  } catch (error) {
    console.error(`could not read the project graph: ${error.message}`);
    return undefined;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  const options = readOptions();
  const candidates = await candidatesOf(options);
  const changes = await changesOf(options);
  const { selected, reasons } = selectReleaseAffected({
    candidates,
    ...changes,
    inputsOf: await readInputs(candidates, options.target),
    projects:
      changes.deletedFiles.length > 0 ? await readProjects() : undefined,
  });
  for (const [project, reason] of Object.entries(reasons)) {
    const verdict = selected.includes(project) ? 'kept' : 'dropped';
    console.error(`${verdict} ${project}: ${reason}`);
  }
  for (const project of selected) console.log(project);
}

if (import.meta.filename === process.argv[1]) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
