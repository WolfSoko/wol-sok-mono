import analog from '@analogjs/platform';
import angular from '@analogjs/vite-plugin-angular';
import { firebaseSsrNitro } from '../../tools/vite/firebase-ssr-nitro.mts';
import { workspaceFile } from '../../tools/vite/workspace-file.mts';
import { ConfigEnv, defineConfig } from 'vite';

import { ViteUserConfig } from 'vitest/config';

export default defineConfig(({ mode }: ConfigEnv): ViteUserConfig => {
  return {
    root: 'apps/pacetrainer',
    publicDir: 'src/public',
    cacheDir: `../../node_modules/.vite/apps/pacetrainer`,
    build: {
      outDir: '../../dist/apps/pacetrainer/client',
      reportCompressedSize: true,
      target: ['es2020'],
    },
    resolve: {
      // the workspace's @wolsok/* aliases (tsconfig.base.json)
      tsconfigPaths: true,
      mainFields: ['module', 'main'],
      extensions: ['.mjs', '.js', '.ts', '.jsx', '.tsx', '.json'],
    },
    server: {
      fs: {
        // the workspace: the app, its libs and the Fontsource files
        allow: [workspaceFile('.')],
      },
    },
    ssr: {
      noExternal: ['firebase/**', 'firebase-functions/**', 'firebase-admin/**'],
    },
    optimizeDeps: {
      // Analog's auto-discover-deps plugin crawls every package with an fesm
      // module, which reaches @angular/fire. That package lists its `ng add`
      // schematics as runtime dependencies, so the devkit gets dragged into the
      // browser dependency optimization, where esbuild fails on it.
      exclude: [
        '@angular-devkit/core',
        '@angular-devkit/schematics',
        '@schematics/angular',
      ],
    },
    plugins: [
      analog(),
      angular({ inlineStylesExtension: 'scss' }),
      firebaseSsrNitro(),
    ],
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['src/test-setup.ts'],
      include: ['src/**/*.spec.ts'],
      reporters: ['default'],
      coverage: {
        reportsDirectory: '../../coverage/apps/pacetrainer',
        provider: 'v8',
        reporter: ['html', 'lcov', 'text'],
      },
    },
    define: {
      'import.meta.vitest': mode !== 'production',
    },
  };
});
