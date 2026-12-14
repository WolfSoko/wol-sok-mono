# feat-lazy-loading-wave-playground

The loading wave playground of angular-examples (`/loadingWavePlayground`):
try the published directive `@wolsok/loading-wave` live, with its built-in
shaders (`@wolsok/loading-wave/shaders`, which only this lazy page may load:
`tools/angular-examples/check-lazy-shaders.mjs`), four example shaders, a
custom shader editor and colour choices.

Run `npx nx test feat-lazy-loading-wave-playground` for the unit tests; the
e2e is `apps/angular-examples/e2e/loading-wave-playground.spec.ts`.
