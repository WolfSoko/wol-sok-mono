// A federated app's development build writes a folder of its own (#3202, #3235).
//
// The Native Federation dev server (`serve`, `dev: true`) clears its build's
// output folder on start and writes its import map and `-dev.js` shared
// bundles there. Sharing `dist/apps/<app>` with the production build lets a
// dev server empty what `serve-static`, Lighthouse and the deploys read, and
// a production build or cache restore swap the dev server's bundles
// (`ngDevMode is not defined`). So the Angular build behind each federation
// build's `development` configuration writes another folder than the one
// behind `production`, and the `outputs` of both targets name both folders,
// so Nx restores each build into its own.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readProjects } from './workspace-projects.mjs';

const FEDERATION_BUILD = '@angular-architects/native-federation:build';
const CONFIGURATIONS = ['production', 'development'];
const OPTIONS_OUTPUT = '{options.outputPath.base}';

/** The federation build targets (not the dev servers) of every project. */
function federationBuilds(projects) {
  return projects.flatMap(({ path, json }) =>
    Object.entries(json.targets ?? {})
      .filter(
        ([, target]) =>
          target.executor === FEDERATION_BUILD && !target.options?.dev
      )
      .map(([name, target]) => ({ path, project: json, name, target }))
  );
}

/** `project:target:configuration` split into its parts. */
function parseTargetString(targetString) {
  const [project, target, configuration] = targetString.split(':');
  return { project, target, configuration };
}

/** The `outputPath` base a target writes in a configuration. */
function outputBase(target, configuration) {
  const outputPath =
    target.configurations?.[configuration]?.outputPath ??
    target.options?.outputPath;
  return typeof outputPath === 'string' ? outputPath : outputPath?.base;
}

/** Whether `outputs` name the folder `base`, literally or through options. */
function namesOutput(outputs, base, { allowOptions }) {
  return (outputs ?? []).some(
    (output) =>
      output === `{workspaceRoot}/${base}` ||
      (allowOptions && output === OPTIONS_OUTPUT)
  );
}

void describe('federated apps keep their development output apart', () => {
  const projects = readProjects();
  const builds = federationBuilds(projects);

  void it('finds the federation builds', () => {
    assert.ok(builds.length > 0, 'no Native Federation build target found');
  });

  for (const { path, project, name, target } of builds) {
    void describe(`${project.name}:${name}`, () => {
      const angularBuilds = CONFIGURATIONS.map((configuration) => {
        const targetString = target.configurations?.[configuration]?.target;
        assert.ok(
          targetString,
          `${path}: ${name} has no ${configuration} target`
        );
        const ref = parseTargetString(targetString);
        assert.equal(
          ref.project,
          project.name,
          `${path}: ${name} builds another project`
        );
        const angularTarget = project.targets[ref.target];
        assert.ok(angularTarget, `${path}: no target ${ref.target}`);
        return {
          configuration,
          targetName: ref.target,
          angularTarget,
          base: outputBase(angularTarget, ref.configuration),
        };
      });

      void it('writes development and production into different folders', () => {
        const [production, development] = angularBuilds;
        assert.ok(production.base, `${path}: no production outputPath`);
        assert.ok(development.base, `${path}: no development outputPath`);
        assert.notEqual(
          development.base,
          production.base,
          `${path}: the development build writes the production folder ${production.base}`
        );
      });

      void it('names both folders in its outputs and its Angular build’s', () => {
        for (const { targetName, angularTarget, base } of angularBuilds) {
          assert.ok(
            namesOutput(target.outputs, base, { allowOptions: false }),
            `${path}: ${name}.outputs misses {workspaceRoot}/${base}`
          );
          assert.ok(
            namesOutput(angularTarget.outputs, base, { allowOptions: true }),
            `${path}: ${targetName}.outputs misses {workspaceRoot}/${base}`
          );
        }
      });
    });
  }
});
