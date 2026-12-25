// Keeps the Vitest targets the `@nx/vitest` plugin infers working in CI
// (#3523). Nx 24 has no `@nx/vitest:test` executor any more: the inferred
// target runs the Vitest CLI, which refuses an option it does not know, such
// as the `codeCoverage` of Analog's executor, and fails every run with `-c ci`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readJson } from './workspace-projects.mjs';

const PLUGIN = '@nx/vitest';
const ANALOG_EXECUTOR = '@analogjs/vitest-angular:test';
const nxJson = readJson('nx.json');
const testDefaults = [nxJson.targetDefaults.test].flat();

void describe('the inferred Vitest targets', () => {
  void it('run once instead of watching', () => {
    const registration = nxJson.plugins.find(
      (entry) => entry.plugin === PLUGIN
    );
    assert.equal(registration?.options?.testMode, 'run');
  });

  void it('collect coverage in CI', () => {
    const entry = testDefaults.find(({ filter }) => filter?.plugin === PLUGIN);
    assert.deepEqual(entry?.configurations?.ci, { 'coverage.enabled': true });
  });

  void it("get no codeCoverage, which only Analog's executor takes", () => {
    const setting = testDefaults.filter(({ options, configurations }) =>
      [options, ...Object.values(configurations ?? {})].some(
        (values) => values?.codeCoverage !== undefined
      )
    );
    assert.deepEqual(
      setting.map(({ filter }) => filter),
      [{ executor: ANALOG_EXECUTOR }]
    );
  });
});
