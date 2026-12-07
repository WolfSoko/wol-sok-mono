// Keeps the published packages off unpublished workspace libs (#3300). An npm
// consumer gets only what the registry holds, while inside the monorepo the
// path alias resolves any `@wolsok/*` lib, so lint, build and tests pass for
// an import that breaks the package. The `published` constraint in
// `.oxlintrc.json` is the one guard: a project must satisfy the constraints
// of every tag it carries, so `shared`/`infra-shared` still say who may import
// a package, and `published` what it may import. Bundling a workspace lib
// into a package needs a `bundled` tag, a build that inlines the lib and a
// check of the built package, added together (see CLAUDE.md).
import assert from 'node:assert/strict';
import { dirname, matchesGlob } from 'node:path';
import { describe, it } from 'node:test';
import { gitLsFiles, readJson, readProjects } from './workspace-projects.mjs';

const BOUNDARY_RULE = '@nx/enforce-module-boundaries';
const PUBLISHED = 'published';
const PUBLIC_ROOT = 'libs/public/';
// A script under an entry's `src/` (`core/src/`, `shaders/src/` included).
const SOURCE_FILE = /\/src\/.*\.[cm]?[jt]sx?$/;

function boundaryRule() {
  return readJson('.oxlintrc.json').rules[BOUNDARY_RULE];
}

function isPublished(project) {
  return (project.json.tags ?? []).includes(PUBLISHED);
}

function isUnderPublicRoot(project) {
  return project.path.startsWith(PUBLIC_ROOT);
}

/**
 * Whether an override's `files` glob (or an `ignorePatterns` entry) reaches
 * `file`. oxlint, like ESLint,
 * matches a glob without a `/` at any depth (`*.spec.ts`), which
 * `matchesGlob` alone does not.
 */
function overrideReaches(glob, file) {
  return matchesGlob(file, glob.includes('/') ? glob : `**/${glob}`);
}

void describe('the published tag constraint', () => {
  void it('is an error', () => {
    const [severity] = boundaryRule();
    assert.equal(severity, 'error');
  });

  void it('lets a published package depend on published packages only', () => {
    const [, { depConstraints }] = boundaryRule();
    const constraint = depConstraints.find(
      ({ sourceTag }) => sourceTag === PUBLISHED
    );
    assert.ok(constraint, `no ${PUBLISHED} depConstraint in .oxlintrc.json`);
    assert.deepEqual(constraint.onlyDependOnLibsWithTags, [PUBLISHED]);
  });

  void it('applies to every project under libs/public', () => {
    const projects = readProjects().filter(isUnderPublicRoot);
    assert.ok(projects.length > 0, `no project under ${PUBLIC_ROOT}`);
    const untagged = projects
      .filter((project) => !isPublished(project))
      .map(({ path }) => dirname(path));
    assert.deepEqual(untagged, []);
  });

  void it('is carried only by projects under libs/public', () => {
    const elsewhere = readProjects()
      .filter((project) => isPublished(project) && !isUnderPublicRoot(project))
      .map(({ path }) => dirname(path));
    assert.deepEqual(elsewhere, []);
  });

  // An override's options replace the rule's for its files, so one setting
  // the boundary rule there would drop the published constraint.
  void it('is not replaced by an override for a published package', () => {
    const publicFiles = gitLsFiles(PUBLIC_ROOT);
    const replacing = readJson('.oxlintrc.json')
      .overrides.filter(
        ({ files, rules }) =>
          BOUNDARY_RULE in (rules ?? {}) &&
          publicFiles.some((file) =>
            files.some((glob) => overrideReaches(glob, file))
          )
      )
      .map(({ files }) => files.join(', '));
    assert.deepEqual(replacing, []);
  });

  void it('allows no workspace lib by name', () => {
    const [, { allow = [] }] = boundaryRule();
    const wide = allow.filter(
      (entry) => entry.includes('@wolsok') || /^[*.]+$/.test(entry)
    );
    assert.deepEqual(wide, []);
  });

  // Ignored files are not linted at all: generator templates
  // (`*__template__`) and build-output fixtures may be, sources may not.
  void it('is not skipped for a source of a published package', () => {
    const { ignorePatterns = [] } = readJson('.oxlintrc.json');
    const ignored = gitLsFiles(PUBLIC_ROOT)
      .filter((file) => SOURCE_FILE.test(file))
      .filter((file) =>
        ignorePatterns.some((glob) => overrideReaches(glob, file))
      );
    assert.deepEqual(ignored, []);
  });

  void it('reads an override glob without a slash as reaching any depth', () => {
    const file = `${PUBLIC_ROOT}pkg/src/a.spec.ts`;
    assert.ok(overrideReaches('*.spec.ts', file));
    assert.ok(overrideReaches('libs/public/**', file));
    assert.ok(!overrideReaches('libs/shared/**', file));
  });

  // The inferred lint target reads a project's own .oxlintrc.json, which
  // would take over from the root config and drop the constraint there.
  void it('is not replaced by a lint config of a published package', () => {
    const nested = gitLsFiles(
      `${PUBLIC_ROOT}**/.oxlintrc.json`,
      `${PUBLIC_ROOT}**/.oxlintrc.jsonc`
    );
    assert.deepEqual(nested, []);
  });
});
