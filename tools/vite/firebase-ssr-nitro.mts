import nitro from '@analogjs/vite-plugin-nitro';
import type { Plugin } from 'vite';

/**
 * The Nitro server build of an Analog app that Firebase Hosting serves
 * through a 2nd-gen Cloud Function (`rollapolla-analog`, `pacetrainer`):
 * `/` is prerendered, every other path renders in the function. Nitro writes
 * the function's `package.json` from the packages the server bundle keeps
 * external, and the deploy installs it with `--legacy-peer-deps=false`.
 * SSR comes from `analog()` in the same plugin list, whose options `nitro()`
 * reads: without it, or with `analog({ ssr: false })`, every path that is
 * not prerendered gets the client-only `index.html`.
 */
export function firebaseSsrNitro(): Plugin[] {
  return nitro({
    routeRules: {
      '/': { prerender: true },
    },
    preset: 'firebase',
    firebase: {
      nodeVersion: '22',
      gen: 2,
      httpsOptions: {
        region: 'europe-central2',
        maxInstances: 100,
      },
    },
  });
}
