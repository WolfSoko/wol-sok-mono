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
// It reads only the `project.json` files, which `tools:test` takes as inputs
// (`{workspaceRoot}/**/*.json`), so `nx affected -t test` runs it whenever
// one of them changes; the last test keeps that so.
import assert from 'node:assert/strict';
import { matchesGlob } from 'node:path';
import { describe, it } from 'node:test';
import { readJson, readProjects } from './workspace-projects.mjs';

const FEDERATION = '@angular-architects/native-federation:build';
const APPLICATION = '@angular/build:application';
const CHECK = 'node tools/build-checks/check-import-map.mjs';
const PRODUCTION = 'production';

const WORKSPACE_ROOT = '{workspaceRoot}/';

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
    .find(({ options }) => options.dev !== true);
}

/** The folder the Angular build behind a federation build writes. */
function productionFolder(project, federation) {
  assert.ok(
    federation.options.target,
    `${project.name}:${federation.name}:${PRODUCTION} names no build target`
  );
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

const projects = readProjects();

const federatedProjects = projects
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

      void it('caches its federation build on the production inputs', () => {
        const target = project.targets[federation.name];
        assert.equal(
          target.cache,
          true,
          `${project.name}:${federation.name} is not cached (no targetDefaults entry matches its name)`
        );
        assert.ok(
          target.inputs?.includes('production') &&
            target.inputs.includes('^production'),
          `${project.name}:${federation.name} lacks the production inputs, so a spec change would redeploy it`
        );
      });

      void it('ends its production build with the import map check', () => {
        const folder = productionFolder(project, federation);
        assert.ok(folder, `${project.name}: no production folder`);
        const { build } = project.targets;
        assert.equal(
          build.defaultConfiguration,
          PRODUCTION,
          `${project.name}:build defaults to ${build.defaultConfiguration}: CI's build -c=ci falls back to the default and would skip the check`
        );
        const command = mergedOptions(build, PRODUCTION).command;
        assert.ok(
          runsCheckOn(command, folder),
          `${project.name}:build:${PRODUCTION} does not run "${CHECK} ${folder}" (runs: ${command})`
        );
      });
    });
  }
});

void describe('tools:test', () => {
  void it('takes every file this guard reads as an input', () => {
    const inputs = readJson('tools/project.json')
      .targets.test.inputs.filter(
        (input) => typeof input === 'string' && input.startsWith(WORKSPACE_ROOT)
      )
      .map((input) => input.slice(WORKSPACE_ROOT.length));
    for (const { path } of projects) {
      assert.ok(
        inputs.some((input) => matchesGlob(path, input)),
        `tools:test does not take ${path} as an input, so nx affected misses a change to it`
      );
    }
  });
});
