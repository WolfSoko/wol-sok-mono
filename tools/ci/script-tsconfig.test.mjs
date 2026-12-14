// Every script oxlint lints belongs to the program of its nearest
// tsconfig.json (#3074, #3133). Type-aware oxlint types a file in that
// program; a file it leaves out lands in a fallback program built from
// whatever other unowned files the same run lints, so its type-aware findings
// changed between `nx lint <project>`, a batched lint run and `npx oxlint .`.
// It also fails on a tsconfig reference to a config that does not exist
// (#3143), which TypeScript and tsgolint skip with an error.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { describe, it } from 'node:test';
import ts from 'typescript';
import {
  assertRunsOnEveryCiRun,
  gitLsFiles,
  ROOT,
  TSCONFIG,
  lintedScripts,
  nearestTsconfig,
} from './workspace-projects.mjs';

// No input of `tools:test` matches a new script in an app or lib (that would
// be every source file), so `nx affected` would not run this guard for it:
// CI runs it on every run as a step of its own, outside Nx (#3436).
const GUARD_STEP_NAME = '- name: Scripts belong to their tsconfig';
const GUARD_COMMAND = 'run: node --test tools/ci/script-tsconfig.test.mjs';

function parseTsconfig(absolutePath) {
  return ts.getParsedCommandLineOfConfigFile(
    absolutePath,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(
          ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')
        );
      },
    }
  );
}

/**
 * The files of a tsconfig's program and of every project it references,
 * transitively, relative to the root. A reference to a missing config owns
 * nothing, as for TypeScript and tsgolint; `danglingReferences` fails on it.
 */
function ownedFiles(tsconfigPath, seen = new Set()) {
  const absolutePath = resolve(ROOT, tsconfigPath);
  if (seen.has(absolutePath) || !existsSync(absolutePath)) return [];
  seen.add(absolutePath);
  const parsed = parseTsconfig(absolutePath);
  const referenced = (parsed.projectReferences ?? []).flatMap((reference) =>
    ownedFiles(ts.resolveProjectReferencePath(reference), seen)
  );
  return [
    ...parsed.fileNames.map((file) => relative(ROOT, file)),
    ...referenced,
  ];
}

/** The scripts their nearest tsconfig.json does not own, by that config. */
function unownedScripts() {
  const owned = new Map();
  const unowned = {};
  for (const path of lintedScripts()) {
    const tsconfig = nearestTsconfig(path) ?? `(no ${TSCONFIG})`;
    if (!owned.has(tsconfig)) {
      owned.set(
        tsconfig,
        new Set(tsconfig.startsWith('(') ? [] : ownedFiles(tsconfig))
      );
    }
    if (!owned.get(tsconfig).has(path)) (unowned[tsconfig] ??= []).push(path);
  }
  return unowned;
}

/** Each tracked tsconfig's references to a config that does not exist. */
function danglingReferences() {
  return gitLsFiles('tsconfig*.json', '**/tsconfig*.json').flatMap((path) =>
    (parseTsconfig(resolve(ROOT, path)).projectReferences ?? [])
      .map((reference) => ts.resolveProjectReferencePath(reference))
      .filter((referenced) => !existsSync(referenced))
      .map((referenced) => `${path} → ${relative(ROOT, referenced)}`)
  );
}

void describe('the linted scripts', () => {
  void it('each belong to the program of their nearest tsconfig.json, so type-aware lint types them the same on every run', () => {
    assert.deepEqual(
      unownedScripts(),
      {},
      'widen the "include" of the named tsconfig.json or of a config it references'
    );
  });
});

void describe('the tsconfig references', () => {
  void it('each name an existing config, which TypeScript and tsgolint would skip with an error', () => {
    assert.deepEqual(
      danglingReferences(),
      [],
      'drop the reference or add the config it names'
    );
  });
});

void describe('the CI workflow', () => {
  void it('runs this guard on every run, outside the affected tasks', () => {
    assertRunsOnEveryCiRun(GUARD_STEP_NAME, GUARD_COMMAND);
  });
});
