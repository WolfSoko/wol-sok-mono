// Keeps the `feat-shared` and `feature:game-kit` tag constraints in
// `.oxlintrc.json` the guards of what their libs may import. The `feat-shared`
// constraint is the one guard for a `feat-shared` lib (#3237). The engine
// (`feat-shared-bacteria-engine`) runs in the Cloud Functions too (ADR 0011),
// so it must reach no Angular, NgRx, RxJS or Firebase package (the web SDK,
// its `@firebase/*` sub-packages or the Admin SDK, #3262) and neither the
// game's rendering nor its sound lib; no override of its own repeats that.
// The `feature:game-kit` constraint (the game's rendering and sound libs)
// keeps out of the same Firebase packages: Firebase stays in the game lib and
// the Cloud Functions app.
import assert from 'node:assert/strict';
import { matchesGlob } from 'node:path';
import { describe, it } from 'node:test';
import { readJson } from './workspace-projects.mjs';

const FIREBASE_PACKAGES = [
  'firebase',
  'firebase/*',
  '@firebase/*',
  'firebase-admin',
  'firebase-admin/*',
];
const BANNED_PACKAGES = [
  '@angular/*',
  '@ngrx/*',
  'rxjs',
  'rxjs/*',
  ...FIREBASE_PACKAGES,
];
const ENGINE_PROJECT = 'libs/features/bacteria-engine/project.json';
const BROWSER_ONLY_LIBS = [
  'libs/features/bacteria-rendering/project.json',
  'libs/features/bacteria-sound/project.json',
];

const BOUNDARY_RULE = '@nx/enforce-module-boundaries';
const IMPORT_RULES = [BOUNDARY_RULE, 'no-restricted-imports'];
const ENGINE_SOURCE = 'libs/features/bacteria-engine/src/index.ts';

function constraintOf(sourceTag) {
  const [, { depConstraints }] =
    readJson('.oxlintrc.json').rules[BOUNDARY_RULE];
  const constraint = depConstraints.find(
    (candidate) => candidate.sourceTag === sourceTag
  );
  assert.ok(constraint, `no ${sourceTag} depConstraint in .oxlintrc.json`);
  return constraint;
}

function missingBans(sourceTag, packages) {
  const banned = constraintOf(sourceTag).bannedExternalImports ?? [];
  return packages.filter((name) => !banned.includes(name));
}

void describe('the feat-shared tag constraint', () => {
  void it('is an error', () => {
    const [severity] = readJson('.oxlintrc.json').rules[BOUNDARY_RULE];
    assert.equal(severity, 'error');
  });

  void it('applies to the engine', () => {
    assert.ok(readJson(ENGINE_PROJECT).tags.includes('feat-shared'));
  });

  void it('bans the packages that keep a lib out of Node', () => {
    assert.deepEqual(missingBans('feat-shared', BANNED_PACKAGES), []);
  });

  void it("allows no tag of the game's rendering or sound lib", () => {
    const allowed = constraintOf('feat-shared').onlyDependOnLibsWithTags ?? [];
    assert.notDeepEqual(allowed, [], 'feat-shared names no allowed tags');
    const reachable = BROWSER_ONLY_LIBS.filter((path) =>
      readJson(path).tags.some((tag) =>
        allowed.some((pattern) => matchesGlob(tag, pattern))
      )
    );
    assert.deepEqual(reachable, []);
  });

  // An override reaching the engine may neither repeat the ban nor turn the
  // boundary rule down.
  void it('is neither repeated nor overridden for the engine', () => {
    const touching = readJson('.oxlintrc.json')
      .overrides.filter(
        ({ files, rules }) =>
          IMPORT_RULES.some((rule) => rule in (rules ?? {})) &&
          files.some((glob) => matchesGlob(ENGINE_SOURCE, glob))
      )
      .map(({ files }) => files.join(', '));
    assert.deepEqual(touching, []);
  });
});

void describe('the feature:game-kit tag constraint', () => {
  void it('applies to the rendering and sound libs', () => {
    const untagged = BROWSER_ONLY_LIBS.filter(
      (path) => !readJson(path).tags.includes('feature:game-kit')
    );
    assert.deepEqual(untagged, []);
  });

  void it('bans every Firebase package', () => {
    assert.deepEqual(missingBans('feature:game-kit', FIREBASE_PACKAGES), []);
  });
});
