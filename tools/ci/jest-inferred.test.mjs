// Keeps every Jest target inferred by `@nx/jest/plugin` (#3444). Nx 24 has no
// `@nx/jest:jest` executor any more, and the Jest defaults (`passWithNoTests`, the
// `ci` configuration's `ci` and `coverage`) reach a target only through the
// plugin-filtered entry of nx.json's `targetDefaults.test`, which no target
// matches once its project.json sets its own executor or command.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, matchesGlob } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT, gitLsFiles, readJson } from './workspace-projects.mjs';

const PLUGIN = '@nx/jest/plugin';
const REMOVED_EXECUTOR = '@nx/jest:jest';
const nxJson = readJson('nx.json');
const registrations = nxJson.plugins.filter(
  (entry) => typeof entry === 'object' && entry.plugin === PLUGIN
);

/** Whether a registration's `include`/`exclude` let it read `file`. */
function readsFile(registration, file) {
  const included =
    !registration.include ||
    registration.include.some((glob) => matchesGlob(file, glob));
  const excluded = (registration.exclude ?? []).some((glob) =>
    matchesGlob(file, glob)
  );
  return included && !excluded;
}

/**
 * The Jest configs the plugin makes targets of: those beside a project.json,
 * except one listing the workspace's projects (`getJestProjectsAsync()`, the
 * root config), which the plugin skips.
 */
function projectJestConfigs() {
  const projectRoots = new Set(
    gitLsFiles('project.json', '**/project.json').map((path) => dirname(path))
  );
  return gitLsFiles('jest.config.*', '**/jest.config.*').filter(
    (file) =>
      projectRoots.has(dirname(file)) &&
      !readFileSync(join(ROOT, file), 'utf8').includes('getJestProjectsAsync()')
  );
}

void describe('the Jest targets', () => {
  void it('name the removed executor nowhere', () => {
    const naming = [
      'nx.json',
      ...gitLsFiles('project.json', '**/project.json'),
    ].filter((path) =>
      readFileSync(join(ROOT, path), 'utf8').includes(`"${REMOVED_EXECUTOR}"`)
    );
    assert.deepEqual(naming, []);
  });

  void it('get the Jest defaults from the plugin entry of targetDefaults.test', () => {
    const entry = [nxJson.targetDefaults.test]
      .flat()
      .find((candidate) => candidate.filter?.plugin === PLUGIN);
    assert.ok(entry, `targetDefaults.test needs an entry for ${PLUGIN}`);
    assert.equal(entry.options?.passWithNoTests, true);
    assert.deepEqual(entry.configurations?.ci, { ci: true, coverage: true });
  });

  void it('are reached by targetDefaults.test, not by an executor key', () => {
    // Nx tries a target's executor key before its name, and an inferred Jest
    // target runs on nx:run-commands: such a key would replace the test
    // defaults (inputs, outputs, cache, coverage) for every Jest target.
    assert.equal(nxJson.targetDefaults['nx:run-commands'], undefined);
  });

  void it('are each inferred by exactly one registration of the plugin', () => {
    const configs = projectJestConfigs();
    assert.ok(configs.length > 0, 'found no Jest config beside a project.json');
    const unread = configs.filter(
      (file) => registrations.filter((r) => readsFile(r, file)).length !== 1
    );
    assert.deepEqual(unread, []);
  });

  void it('are not overridden by an executor or command in a project.json', () => {
    const overriding = projectJestConfigs().flatMap((file) => {
      const targetName = registrations.find((r) => readsFile(r, file))?.options
        ?.targetName;
      const projectPath = join(dirname(file), 'project.json');
      const target = readJson(projectPath).targets?.[targetName];
      const o = target?.options ?? {};
      return target?.executor ||
        target?.command ||
        o.command ||
        o.commands ||
        o.jestConfig
        ? [`${projectPath}: ${targetName}`]
        : [];
    });
    assert.deepEqual(overriding, []);
  });
});
