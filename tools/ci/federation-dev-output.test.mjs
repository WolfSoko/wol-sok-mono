// A federated app's development build writes a folder of its own (#3202, #3235).
//
// The Native Federation dev server (`serve`, `dev: true`) clears its build's
// output folder on start and writes its import map and `-dev.js` shared
// bundles there. Sharing `dist/apps/<app>` with the production build lets a
// dev server empty what `serve-static`, Lighthouse and the deploys read, and
// a production build swap the dev server's bundles (`ngDevMode is not
// defined`). So every federation run with `dev: true` (the dev server, a
// development build) ends in another folder than every run without it, and
// each federation build and the Angular build behind it name the folder they
// write in their `outputs`, so Nx caches and restores it.
//
// A change to an app's `project.json` makes only that app affected, never
// `tools`, so `ci-cd.yml` runs this check on every run, outside Nx.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertRunsOnEveryCiRun, readProjects } from './workspace-projects.mjs';

const FEDERATION = '@angular-architects/native-federation:build';
const DEV_SERVER = '@angular/build:dev-server';
const APPLICATION = '@angular/build:application';
const OPTIONS_OUTPUT = '{options.outputPath.base}';

const GUARD_STEP_NAME = '- name: Federated apps keep their dev output apart';
const GUARD_COMMAND =
  'run: node --test tools/ci/federation-dev-output.test.mjs';

/** A target's options merged with one configuration (default if unnamed). */
function mergedOptions(target, configuration) {
  const name = configuration ?? target.defaultConfiguration;
  return { ...target.options, ...target.configurations?.[name] };
}

/** The `outputPath` base of an `outputPath` option, string or object. */
function baseOf(outputPath) {
  return typeof outputPath === 'string' ? outputPath : outputPath?.base;
}

/**
 * Follows a run of `targetName:configuration` through federation and dev
 * server targets to the Angular build it ends in: the folder it writes, that
 * target's name and whether a dev server serves it. A federation target sets
 * no `outputPath` of its own (its string form would move the build into a
 * `browser/` subfolder), so the Angular build's folder is the run's.
 */
function resolveRun(project, targetName, configuration) {
  const id = `${targetName}:${configuration ?? ''}`;
  const target = project.targets?.[targetName];
  assert.ok(target, `${project.name}: no target ${targetName}`);
  const options = mergedOptions(target, configuration);
  const follow = (targetString) => {
    assert.ok(targetString, `${project.name}:${id} names no target`);
    const [ref, refTarget, refConfiguration] = targetString.split(':');
    assert.equal(ref, project.name, `${project.name}:${id} builds ${ref}`);
    return resolveRun(project, refTarget, refConfiguration);
  };
  switch (target.executor) {
    case FEDERATION:
      assert.equal(
        options.outputPath,
        undefined,
        `${project.name}:${id} sets an outputPath: set it on the Angular build`
      );
      return follow(options.target);
    case DEV_SERVER:
      return { ...follow(options.buildTarget), devServer: true };
    case APPLICATION:
      return {
        folder: baseOf(options.outputPath),
        angularTarget: targetName,
        devServer: false,
      };
    default:
      assert.fail(`${project.name}:${id} uses ${target.executor}`);
  }
}

/** Every federation run of a project: one per configuration, or the bare one. */
function federationRuns(project) {
  return Object.entries(project.targets ?? {})
    .filter(([, target]) => target.executor === FEDERATION)
    .flatMap(([name, target]) => {
      const configurations = Object.keys(target.configurations ?? {});
      return (configurations.length > 0 ? configurations : [undefined]).map(
        (configuration) => ({
          name,
          configuration,
          dev: mergedOptions(target, configuration).dev === true,
        })
      );
    });
}

/** Whether one folder is the other or lies inside it: clearing one clears both. */
function overlaps(a, b) {
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

/** `outputs` entry of a literal folder. */
function literalOutput(folder) {
  return `{workspaceRoot}/${folder}`;
}

/** Whether a federation target's `outputs` name the folder. */
function federationNamesFolder(outputs, folder) {
  return (outputs ?? []).includes(literalOutput(folder));
}

/** Whether an Angular build's `outputs` name the folder, or its option. */
function angularNamesFolder(outputs, folder) {
  return (outputs ?? []).some(
    (output) => output === literalOutput(folder) || output === OPTIONS_OUTPUT
  );
}

function label({ name, configuration }) {
  return configuration ? `${name}:${configuration}` : name;
}

const federatedProjects = readProjects()
  .map(({ json }) => json)
  .filter((project) => federationRuns(project).length > 0);

void describe('federated apps keep their development output apart', () => {
  void it('finds the federated apps', () => {
    assert.ok(federatedProjects.length > 0, 'no Native Federation target');
  });

  for (const project of federatedProjects) {
    void describe(project.name, () => {
      // Resolved inside each test, so a malformed project.json fails a named
      // test of its project rather than the whole file.
      const runs = () =>
        federationRuns(project).map((run) => ({
          ...run,
          ...resolveRun(project, run.name, run.configuration),
        }));

      void it('runs dev servers and dev builds outside the production folders', () => {
        const all = runs();
        const production = all.filter((run) => !run.dev);
        assert.ok(
          production.length > 0,
          `${project.name}: no production build`
        );
        for (const dev of all.filter((run) => run.dev)) {
          assert.ok(dev.folder, `${project.name}:${label(dev)} has no folder`);
          for (const prod of production) {
            assert.ok(
              !overlaps(dev.folder, prod.folder),
              `${project.name}:${label(dev)} writes ${dev.folder}, overlapping ${label(prod)}'s folder ${prod.folder}`
            );
          }
        }
      });

      void it('names the folder each build writes in its outputs', () => {
        for (const run of runs().filter(({ devServer }) => !devServer)) {
          const { outputs } = project.targets[run.name];
          assert.ok(
            federationNamesFolder(outputs, run.folder),
            `${project.name}:${run.name}.outputs misses ${literalOutput(run.folder)}`
          );
          const angular = project.targets[run.angularTarget];
          assert.ok(
            angularNamesFolder(angular.outputs, run.folder),
            `${project.name}:${run.angularTarget}.outputs misses ${run.folder}`
          );
        }
      });
    });
  }
});

void describe('the CI workflow', () => {
  void it('runs this guard on every run, outside the affected tasks', () => {
    assertRunsOnEveryCiRun(GUARD_STEP_NAME, GUARD_COMMAND);
  });
});
