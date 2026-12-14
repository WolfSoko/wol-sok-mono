// Every federated app's production build checks its import map (#3387, #3388).
//
// `tools/build-checks/check-import-map.mjs` fails a federation build whose
// scripts import a bare specifier its `importmap.json` / `remoteEntry.json`
// cannot resolve, or a name a shared bundle does not export, which the
// browser answers at runtime with a blank page (#3287, #3346). The shell and
// each remote run it at the end of their production `build`, after their
// Native Federation build; this guard keeps a new federated app from
// shipping without it.
//
// A change to an app's `project.json` makes only that app affected, never
// `tools`, so `ci-cd.yml` runs this check on every run, outside Nx.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertRunsOnEveryCiRun, readProjects } from './workspace-projects.mjs';

const FEDERATION = '@angular-architects/native-federation:build';
const APPLICATION = '@angular/build:application';
const CHECK = 'node tools/build-checks/check-import-map.mjs';
const PRODUCTION = 'production';

const GUARD_STEP_NAME = '- name: Federated apps check their import map';
const GUARD_COMMAND =
  'run: node --test tools/ci/federation-import-map-check.test.mjs';

/** A target's options merged with one of its configurations. */
function mergedOptions(target, configuration) {
  return { ...target.options, ...target.configurations?.[configuration] };
}

/** The production federation target of a project: its name and options. */
function productionFederation(project) {
  return Object.entries(project.targets ?? {})
    .filter(([, target]) => target.executor === FEDERATION)
    .map(([name, target]) => ({
      name,
      options: mergedOptions(target, PRODUCTION),
    }))
    .find(({ options }) => options.dev !== true && options.target);
}

/** The folder the Angular build behind a federation build writes. */
function productionFolder(project, federation) {
  const [ref, targetName, configuration] = federation.options.target.split(':');
  assert.equal(
    ref,
    project.name,
    `${project.name}:${federation.name} builds ${ref}`
  );
  const angular = project.targets?.[targetName];
  assert.equal(
    angular?.executor,
    APPLICATION,
    `${project.name}:${federation.name} builds ${targetName}, no Angular build`
  );
  const { outputPath } = mergedOptions(angular, configuration);
  return typeof outputPath === 'string' ? outputPath : outputPath?.base;
}

/** Whether a command runs the check on the folder, as a whole word. */
function runsCheckOn(command, folder) {
  const escaped = `${CHECK} ${folder}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|&& )${escaped}( |$)`).test(command ?? '');
}

const federatedProjects = readProjects()
  .map(({ json }) => json)
  .map((project) => ({ project, federation: productionFederation(project) }))
  .filter(({ federation }) => federation !== undefined);

void describe('federated apps check their import map', () => {
  void it('finds the shell and the remotes', () => {
    const names = federatedProjects.map(({ project }) => project.name);
    for (const app of [
      'angular-examples',
      'fourier-analysis-remote',
      'shader-examples-remote',
    ]) {
      assert.ok(
        names.includes(app),
        `${app} has no production federation build`
      );
    }
  });

  for (const { project, federation } of federatedProjects) {
    void describe(project.name, () => {
      void it('runs build after its federation build', () => {
        const build = project.targets.build;
        assert.ok(build, `${project.name} has no build target`);
        assert.notEqual(
          federation.name,
          'build',
          `${project.name}:build is the federation build: rename it build-federation and run the check in a build after it`
        );
        assert.ok(
          (build.dependsOn ?? []).includes(federation.name),
          `${project.name}:build does not depend on ${federation.name}`
        );
      });

      void it('ends its production build with the import map check', () => {
        const folder = productionFolder(project, federation);
        assert.ok(folder, `${project.name}: no production folder`);
        const command = mergedOptions(
          project.targets.build,
          PRODUCTION
        ).command;
        assert.ok(
          runsCheckOn(command, folder),
          `${project.name}:build:${PRODUCTION} does not run "${CHECK} ${folder}" (runs: ${command})`
        );
      });
    });
  }
});

void describe('the CI workflow', () => {
  void it('runs this guard on every run, outside the affected tasks', () => {
    assertRunsOnEveryCiRun(GUARD_STEP_NAME, GUARD_COMMAND);
  });
});
