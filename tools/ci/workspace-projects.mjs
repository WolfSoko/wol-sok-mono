// The workspace's project.json files and target inputs, as the tools/ci
// tests read them.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, matchesGlob } from 'node:path';
import { matchGlobPaths } from 'nx/src/native/index.js';

export const ROOT = join(import.meta.dirname, '..', '..');

export function readJson(path) {
  return JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
}

/** The tracked files matching the git pathspecs, relative to the root. */
export function gitLsFiles(...pathspecs) {
  return lsFiles('--', ...pathspecs);
}

/** The tracked files Nx sees: it drops those a `.gitignore` names. */
export function trackedFilesOfNx() {
  const ignored = new Set(
    lsFiles('--cached', '--ignored', '--exclude-standard')
  );
  return lsFiles().filter((file) => !ignored.has(file));
}

function lsFiles(...args) {
  return execFileSync('git', ['ls-files', ...args], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter((path) => path !== '');
}

/** Every tracked `project.json` as `{ path, json }`. */
export function readProjects() {
  return gitLsFiles('project.json', '**/project.json').map((path) => ({
    path,
    json: readJson(path),
  }));
}

/** The deepest of the `projects` (`{ path, json }`) holding `file`. */
export function projectOf(file, projects) {
  return projects
    .map((project) => ({ ...project, root: dirname(project.path) }))
    .filter(({ root }) => root === '.' || file.startsWith(`${root}/`))
    .sort((a, b) => b.root.length - a.root.length)[0];
}

/** The plain string inputs of an inputs list (leaves out object inputs). */
export function stringInputs(inputs) {
  return (inputs ?? []).filter((input) => typeof input === 'string');
}

/** The workflow that runs the checks of every push and pull request. */
export const CI_WORKFLOW = '.github/workflows/ci-cd.yml';

/** The targets CI runs on the affected projects, as `CI_WORKFLOW` names them. */
export function ciTargets() {
  const workflow = readFileSync(join(ROOT, CI_WORKFLOW), 'utf8');
  const call = workflow.match(/nx affected -t="([^"]+)"/);
  assert.ok(call, `${CI_WORKFLOW} has no nx affected -t call`);
  return call[1].split(',');
}

/** Keys that would let a step be skipped or fail without failing the run. */
export const SKIPPING_KEYS = /^\s+(if|continue-on-error):/m;

/** The lines of the step named `name`, up to the next step or job. */
export function stepBlock(workflow, name) {
  const lines = workflow.split('\n');
  const start = lines.findIndex((line) => line.trim() === name);
  if (start === -1) return null;
  const indent = lines[start].indexOf('-');
  const end = lines.findIndex(
    (line, i) => i > start && line.trim() !== '' && line.search(/\S/) <= indent
  );
  return lines.slice(start, end === -1 ? undefined : end).join('\n');
}

/**
 * Asserts that the CI workflow runs a guard as the step `name` with the
 * command `command` on every run: a step outside Nx, with no `if:` or
 * `continue-on-error`. A guard needs one where no input of `tools:test`
 * matches the files it checks (a renamed file of any type, a new script in
 * any project), so `nx affected` would not run it (#3436).
 */
export function assertRunsOnEveryCiRun(name, command) {
  const step = stepBlock(readFileSync(join(ROOT, CI_WORKFLOW), 'utf8'), name);
  assert.ok(step, `${CI_WORKFLOW} has no step "${name}"`);
  assert.ok(step.includes(command), step);
  assert.doesNotMatch(step, SKIPPING_KEYS);
}

const TOOLS_PROJECT = 'tools/project.json';
/** The prefix of an input naming files relative to the workspace root. */
export const WORKSPACE_ROOT_INPUT = '{workspaceRoot}/';
const WORKSPACE_ROOT_INPUT_PATTERN = /^(!?)\{workspaceRoot\}\//;

/**
 * Asserts that every one of `paths` (relative to the root) matches the
 * `{workspaceRoot}/…` inputs of `tools:test`, `!` exclusions included, by
 * Nx's own glob engine (`matchGlobPaths`, the task hasher's, which lets `*`
 * match dotfiles). `nx affected` selects a task when a changed file matches
 * one of its inputs, so `nx affected -t test` runs a guard whose files all match, and it needs no
 * CI step of its own (#3436). Narrowing those inputs fails the guard here
 * instead of dropping it unseen.
 */
export function assertToolsTestReads(paths) {
  const globs = stringInputs(readJson(TOOLS_PROJECT).targets.test.inputs)
    .filter((input) => WORKSPACE_ROOT_INPUT_PATTERN.test(input))
    .map((input) => input.replace(WORKSPACE_ROOT_INPUT_PATTERN, '$1'));
  assert.ok(paths.length > 0, 'no file to check');
  const matched = matchGlobPaths(globs, paths);
  const unmatched = paths.filter((_, i) => !matched[i]);
  assert.deepEqual(unmatched, [], 'no input of tools:test matches these files');
}

const SCRIPT_FILE = /\.[cm]?[jt]sx?$/;
const DECLARATION_FILE = /\.d\.[cm]?ts$/;
export const TSCONFIG = 'tsconfig.json';

/** The lockfile as a target input: it pins every installed version (#3151). */
export const LOCKFILE_INPUT = '{workspaceRoot}/package-lock.json';

/** The tracked scripts oxlint lints: none its `ignorePatterns` match. */
export function lintedScripts() {
  const { ignorePatterns } = readJson('.oxlintrc.json');
  return gitLsFiles().filter(
    (path) =>
      SCRIPT_FILE.test(path) &&
      !DECLARATION_FILE.test(path) &&
      !ignorePatterns.some((pattern) => matchesGlob(path, pattern))
  );
}

/** The `tsconfig.json` closest above `path`, relative to the root, or null. */
export function nearestTsconfig(path) {
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    const candidate = join(dir, TSCONFIG);
    if (existsSync(join(ROOT, candidate))) return candidate;
    if (dir === '.') return null;
  }
}

/**
 * The paths that belong to the root project: Nx gives a file to the project
 * with the longest root containing it, and to the root project only when no
 * other project's root does.
 */
export function rootProjectFiles(paths) {
  const roots = readProjects()
    .map((project) => dirname(project.path))
    .filter((root) => root !== '.');
  return paths.filter(
    (path) => !roots.some((root) => path.startsWith(`${root}/`))
  );
}
