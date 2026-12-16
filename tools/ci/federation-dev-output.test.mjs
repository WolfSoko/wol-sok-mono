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
// write in their `outputs`, so Nx caches and restores it. Each names only
// that one folder, since a cache hit restores every folder listed (#3403),
// and a file server serves the folder its build writes, so an e2e run tests
// the build it just made.
//
// Every `project.json` it reads matches an input of `tools:test`, so in Nx's
// legacy affected mode a change to one makes `tools` affected and
// `nx affected -t test` runs this check; it needs no CI step of its own
// (#3436).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertToolsTestReads, readProjects } from './workspace-projects.mjs';

const FEDERATION = '@angular-architects/native-federation:build';
const DEV_SERVER = '@angular/build:dev-server';
const APPLICATION = '@angular/build:application';
const FILE_SERVER = '@nx/web:file-server';
const RUN_COMMANDS = 'nx:run-commands';
const OPTIONS_OUTPUT = '{options.outputPath.base}';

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

/**
 * The configuration Nx runs a target with when a run asks for `requested`
 * (the command line's, passed unchanged down `dependsOn`): that one where the
 * target has it, else the target's own default.
 */
function resolveConfiguration(target, requested) {
  return requested && target.configurations?.[requested]
    ? requested
    : target.defaultConfiguration;
}

/**
 * Follows a run of a file server or a run-commands build to the federation or
 * Angular build behind it and returns the folder that build writes: through
 * `buildTarget` where the target names one, else through its one `dependsOn`
 * target of the same project.
 */
function builtFolder(project, targetName, requested) {
  const target = project.targets?.[targetName];
  assert.ok(target, `${project.name}: no target ${targetName}`);
  const configuration = resolveConfiguration(target, requested);
  const id = `${project.name}:${targetName}:${configuration ?? ''}`;
  if (target.executor !== FILE_SERVER && target.executor !== RUN_COMMANDS) {
    return resolveRun(project, targetName, configuration).folder;
  }
  const { buildTarget } = mergedOptions(target, configuration);
  if (buildTarget) {
    // The file server runs `nx run <buildTarget>` itself: a run of its own.
    const [ref, refTarget, refConfiguration] = buildTarget.split(':');
    assert.equal(ref, project.name, `${id} builds ${ref}`);
    return builtFolder(project, refTarget, refConfiguration);
  }
  const dependencies = (target.dependsOn ?? []).filter(
    (dependency) =>
      typeof dependency === 'string' && !dependency.startsWith('^')
  );
  assert.equal(dependencies.length, 1, `${id} depends on no single build`);
  const [dependency] = dependencies;
  return builtFolder(project, dependency, requested);
}

/** Every run of a target: one per configuration, plus the bare one. */
function runsOf(target) {
  return [undefined, ...Object.keys(target.configurations ?? {})];
}

/** The literal `dist/apps` folders a target's `outputs` name. */
function literalAppFolders(outputs) {
  return (outputs ?? []).filter((output) =>
    output.startsWith(literalOutput('dist/apps/'))
  );
}

function label({ name, configuration }) {
  return configuration ? `${name}:${configuration}` : name;
}

const projects = readProjects();
const federatedProjects = projects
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

      // A cache hit restores every folder a target's outputs name: a
      // production build listing the -dev folder too put an old copy over a
      // running dev server (#3403).
      void it('names one literal output folder per build target', () => {
        for (const [name, target] of Object.entries(project.targets)) {
          if (
            target.executor !== FEDERATION &&
            target.executor !== APPLICATION
          ) {
            continue;
          }
          const folders = literalAppFolders(target.outputs);
          assert.ok(
            folders.length <= 1,
            `${project.name}:${name}.outputs names ${folders.join(' and ')}: give each configuration's folder a target of its own, or use ${OPTIONS_OUTPUT}`
          );
        }
      });

      // A file server serving another folder than its build writes let the
      // remotes' e2e test a stale or empty production folder (#3403).
      void it('serves the folder its build writes', () => {
        for (const [name, target] of Object.entries(project.targets)) {
          if (target.executor !== FILE_SERVER) continue;
          for (const configuration of runsOf(target)) {
            const served = mergedOptions(
              target,
              resolveConfiguration(target, configuration)
            ).staticFilePath;
            assert.equal(
              served,
              builtFolder(project, name, configuration),
              `${project.name}:${label({ name, configuration })} serves ${served}, not the folder its build writes`
            );
          }
        }
      });
    });
  }
});

void describe('nx affected', () => {
  void it('runs this guard for a change to any project.json', () => {
    assertToolsTestReads(projects.map(({ path }) => path));
  });
});
