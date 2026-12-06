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
 * server targets to the Angular build it ends in: the folder it writes (a
 * federation `outputPath` wins over the Angular one, as in the builder) and
 * whether a dev server serves it.
 */
function resolveRun(project, targetName, configuration, seen = new Set()) {
  const id = `${targetName}:${configuration ?? ''}`;
  assert.ok(!seen.has(id), `${project.name}: target cycle at ${id}`);
  seen.add(id);
  const target = project.targets?.[targetName];
  assert.ok(target, `${project.name}: no target ${targetName}`);
  const options = mergedOptions(target, configuration);
  const follow = (targetString) => {
    assert.ok(targetString, `${project.name}:${id} names no target`);
    const [ref, refTarget, refConfiguration] = targetString.split(':');
    assert.equal(ref, project.name, `${project.name}:${id} builds ${ref}`);
    return resolveRun(project, refTarget, refConfiguration, seen);
  };
  switch (target.executor) {
    case FEDERATION: {
      const run = follow(options.target);
      // The builder's own fallback when no target sets an outputPath.
      const folder =
        baseOf(options.outputPath) ?? run.folder ?? `dist/${project.name}`;
      return { ...run, folder };
    }
    case DEV_SERVER:
      return { ...follow(options.buildTarget), devServer: true };
    case APPLICATION:
      return {
        folder: baseOf(options.outputPath),
        angularFolder: baseOf(options.outputPath),
        buildTarget: targetName,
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

/** Whether `outputs` name the folder, literally or through the option. */
function namesFolder(outputs, folder, { allowOptions }) {
  return (outputs ?? []).some(
    (output) =>
      output === `{workspaceRoot}/${folder}` ||
      (allowOptions && output === OPTIONS_OUTPUT)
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
          const federation = project.targets[run.name];
          const angular = project.targets[run.buildTarget];
          assert.ok(
            namesFolder(federation.outputs, run.folder, {
              allowOptions: false,
            }),
            `${project.name}:${run.name}.outputs misses {workspaceRoot}/${run.folder}`
          );
          assert.ok(
            namesFolder(angular.outputs, run.angularFolder, {
              allowOptions: true,
            }),
            `${project.name}:${run.buildTarget}.outputs misses ${run.angularFolder}`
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
