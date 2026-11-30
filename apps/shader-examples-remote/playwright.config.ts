import { workspaceRoot } from '@nx/devkit';
import { nxE2EPreset } from '@nx/playwright/preset';
import { defineConfig, devices } from '@playwright/test';
import { nxServer } from '@wolsok/shared-e2e-server';

const baseURL = process.env['BASE_URL'] || 'http://localhost:4203';

/**
 * Opens the remote on its own, as https://shader-examples.wolsok.de/ serves
 * it, never through the shell (#3287).
 */
export default defineConfig({
  ...nxE2EPreset(__filename, { testDir: './e2e' }),
  timeout: 120_000,
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  // an Nx task that e2e-ci depends on and waits for (see CLAUDE.md, Testing)
  webServer: nxServer('shader-examples-remote:serve-static', baseURL, {
    cwd: workspaceRoot,
    timeout: process.env['CI'] ? 360_000 : 120_000,
  }),
  // Chromium only: what breaks a standalone remote is the import map, which
  // es-module-shims resolves the same in every browser.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
