import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface BuildTarget {
  inputs: unknown[];
  options: Record<string, unknown>;
  configurations: Record<string, Record<string, unknown>>;
}

const project = JSON.parse(
  readFileSync(join(__dirname, '..', 'project.json'), 'utf8')
) as { targets: Record<string, BuildTarget> };

/** The options that make the e2e build what it is. */
const E2E_OWN = [
  'outputPath',
  'fileReplacements',
  'serviceWorker',
  'outputHashing',
] as const;

function without(
  options: Record<string, unknown>,
  keys: readonly string[]
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(options).filter(([key]) => !keys.includes(key))
  );
}

// Nx hands a dependency no configuration it resolved by default, so the e2e
// build is a target of its own (#3368), a copy of `esbuild`'s options.
describe('the e2e build', () => {
  const app = project.targets['esbuild'];
  const e2e = project.targets['esbuild-e2e'];

  it("builds what the app's build does", () => {
    expect(without(e2e.options, E2E_OWN)).toEqual(
      without(app.options, E2E_OWN)
    );
  });

  // Both name the chunk optimizer's switch (#3393), which a shell variable
  // can set over the project's .env.
  it("hashes what the app's build hashes", () => {
    expect(e2e.inputs).toEqual(app.inputs);
    expect(app.inputs).toContainEqual({ env: 'NG_BUILD_OPTIMIZE_CHUNKS' });
  });

  it('builds like production, against the emulators, in a folder of its own', () => {
    const production = app.configurations['production'];
    expect(e2e.options['serviceWorker']).toBe(production['serviceWorker']);
    expect(e2e.options['outputHashing']).toBe(production['outputHashing']);
    expect(e2e.options['fileReplacements']).toEqual([
      {
        replace: 'apps/bacteria-game-remote/src/environments/environment.ts',
        with: 'apps/bacteria-game-remote/src/environments/environment.e2e.ts',
      },
    ]);
    expect(e2e.options['outputPath']).toEqual({
      base: 'dist/apps/bacteria-game-remote-e2e',
      browser: '',
    });
  });
});
