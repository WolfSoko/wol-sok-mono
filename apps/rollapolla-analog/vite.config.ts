import analog from '@analogjs/platform';
import angular from '@analogjs/vite-plugin-angular';
import { firebaseSsrNitro } from '../../tools/vite/firebase-ssr-nitro.mts';
import { workspaceFile } from '../../tools/vite/workspace-file.mts';
import { ConfigEnv, defineConfig, Plugin } from 'vite';

import { ViteUserConfig } from 'vitest/config';

export default defineConfig(({ mode }: ConfigEnv): ViteUserConfig => {
  if (mode === 'development') {
    // the admin API (src/server/admin) uses the Auth emulator, as the browser
    // does with environment.develop
    process.env['FIREBASE_AUTH_EMULATOR_HOST'] ??= '127.0.0.1:9099';
  }
  return {
    root: 'apps/rollapolla-analog',
    publicDir: 'src/public',
    cacheDir: `../../node_modules/.vite/apps/rollapolla-analog`,
    build: {
      outDir: '../../dist/apps/rollapolla-analog/client',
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
      optimizeDeps: {
        // Analog 3 pre-bundles @angular/core and @angular/platform-browser for
        // the dev server's SSR, but not this subpath, which app.config.server
        // imports. Left out, it loads a second @angular/platform-browser beside
        // the pre-bundled one and every page fails with NG0201
        // (DomRendererFactory2).
        include: ['@angular/platform-browser/animations'],
      },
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
      // Scan every app source, not just the entry: routes and @defer blocks are
      // lazy, so their dependencies were found only on first use. Vite then
      // re-bundled them and the page ended up with two copies of Angular (NG0203).
      entries: ['src/**/*.ts', '!src/**/*.spec.ts'],
      // What Angular Material imports from the CDK is in no app source, so the
      // scan misses it. Found on the first page load instead, it made Vite
      // reload the page seconds after the server counted as ready.
      include: ['@angular/cdk/scrolling', '@angular/cdk/text-field'],
    },
    plugins: [
      analog(),
      angular({ inlineStylesExtension: 'scss' }),
      firebaseSsrNitro(),
      ...(mode === 'development' ? [useDevelopEnvironment()] : []),
    ],
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['src/test-setup.ts'],
      include: ['src/**/*.spec.ts'],
      server: {
        deps: {
          // @angular/fire ships extensionless ESM imports Node can't load directly
          inline: ['@angular/fire'],
        },
      },
      reporters: ['default'],
      coverage: {
        reportsDirectory: '../../coverage/apps/rollapolla-analog',
        provider: 'v8',
        reporter: ['html', 'lcov', 'text'],
      },
    },
    define: {
      'import.meta.vitest': mode !== 'production',
    },
  };
});

/**
 * Swaps the app's `environments/environment` for `environment.develop`, so
 * `nx serve` and the e2e tests talk to the Firestore emulator, not production.
 */
function useDevelopEnvironment(): Plugin {
  const appSources = '/apps/rollapolla-analog/src/';
  return {
    name: 'rollapolla-develop-environment',
    enforce: 'pre',
    resolveId(source, importer, options) {
      if (
        !importer?.includes(appSources) ||
        !source.endsWith('/environments/environment')
      ) {
        return null;
      }
      return this.resolve(`${source}.develop`, importer, {
        ...options,
        skipSelf: true,
      });
    },
  };
}
