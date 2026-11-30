# Spec: shader-examples-remote fails to bootstrap standalone: @angular/animations/browser not shared ([#3287](https://github.com/WolfSoko/wol-sok-mono/issues/3287))

## Goal

`shader-examples-remote` opened on its own (https://shader-examples.wolsok.de/,
`nx serve shader-examples-remote`) bootstraps again, and a standalone e2e
keeps it that way, as `fourier-analysis-remote`'s does for that remote.

## Today

- Live, https://shader-examples.wolsok.de/ is blank: `Failed to bootstrap the
  application: Error: Unable to resolve specifier '@angular/animations/browser'
  imported from …/_angular_platform_browser_animations.*.js`. The local
  production build reproduces it: its `remoteEntry.json` shares
  `@angular/animations`, `@angular/platform-browser/animations` and
  `…/animations/async`, but not `@angular/animations/browser`, which the
  `@angular/platform-browser/animations` bundle imports by name.
- Cause: `ignoreUnusedDeps` in `tools/federation/workspace-federation.js`.
  Native Federation's `removeUnusedDeps` keeps a shared entry only when the
  app's own code imports it by name, unless the entry carries
  `includeSecondaries` (from `includeSecondaries: { keepAll: true }`), in
  which case it keeps every secondary of a package the app uses. The shader
  lib (`libs/features/lazy/shader-examples`) imports `@angular/animations`
  for its triggers, so the package is shared and esbuild keeps all its
  subpaths external, but no app code imports `@angular/animations/browser`,
  so that secondary is pruned while the shared animations bundle still
  imports it. The same mechanism broke `@angular/platform-browser/animations`
  once, and the file already keeps that package's secondaries with `.patch`.
- `fourier-analysis-remote` and `bacteria-game-remote` use no
  `@angular/animations` of their own: the package is not shared there, so
  their `@angular/platform-browser/animations` bundle holds
  `@angular/animations/browser` itself. Both bootstrap standalone live
  (checked 2026-11-30). The shell shares `@angular/animations/browser`, so
  the remote works inside it.
- `shader-examples-remote` has no e2e, so nothing in CI opens it on its own.

## Decisions

1. **Keep the secondaries of `@angular/animations` in the shared setup.**
   Add the package to the existing `.patch([...], { includeSecondaries: {
   keepAll: true } })` in `workspace-federation.js` and widen its comment.
   Reason: the cause lies in the shared setup, not in this remote; every
   app that imports `@angular/animations` gets the same pruned import map,
   and the header of the file asks to keep the four configs alike. A fix in
   the remote's own `federation.config.js` would redeploy fewer apps, but
   would leave the trap for the next app with animation triggers. The cost:
   all four federation apps redeploy, but only the shader remote's shared
   list changes (the shell shares `@angular/animations/browser` already,
   fourier and the game do not use the package).
2. **A standalone e2e for `shader-examples-remote`.** `playwright.config.ts`
   and `e2e/shader-examples.spec.ts`, shaped like `fourier-analysis-remote`'s:
   its web server through `nxServer('shader-examples-remote:serve-static',
   …)` from `@wolsok/shared-e2e-server`, on port 4203. The spec opens `/`
   and expects the title card ("Some WebGl Shader Examples") and no
   console error saying the app failed to bootstrap. Chromium only: the
   failure is in module resolution, which `es-module-shims` does the same
   in every browser, and the page runs WebGL shaders, which WebKit's
   headless build handles poorly. Reason: CLAUDE.md wants every remote to
   run standalone and its own e2e to serve it that way; this remote had
   none, which is why the break went unseen. The `federation` named input
   holds `workspace-federation.js`, so a future change there makes the e2e
   affected.
3. **`serve-static` serves the build output.** `staticFilePath:
   dist/apps/shader-examples-remote`, `dependsOn: ["build"]`, `watch:
   false`, as CLAUDE.md (Testing) requires for a static server Playwright
   waits for, and as `fourier-analysis-remote` has it.
4. **The e2e folder belongs to a tsconfig.** `tsconfig.editor.json`
   includes `src/**/*.ts` today; widen it to `e2e/**/*.ts` and
   `playwright.config.ts`, so type-aware oxlint types them in the project's
   program (`tools/ci/script-tsconfig.test.mjs`).

5. **CLAUDE.md** (Native Federation) says why the two packages keep their
   secondaries, so the next package with the same trap goes there too.

## Non-goals

- No change to the shader lib's animations (moving them to CSS
  `animate.enter`/`animate.leave` is a topic of its own).
- No e2e for the other remotes beyond what they have: `fourier` has one,
  the game has its own.
- No change to how the shell loads the remote.

## Acceptance

1. https://shader-examples.wolsok.de/ bootstraps standalone without the
   error (after the deploy; checked with a headless browser).
2. `nx serve shader-examples-remote` bootstraps standalone without the
   error (checked by hand in a headless browser).
3. The shell (`angular-examples`) still loads the shader-examples remote:
   `federation-shared-singletons:test` stays green, and the shader route of
   the shell, served with its remotes by `angular-examples:serve-all`, shows
   the title card (checked by hand in a headless browser; the shell has no
   e2e of that route).
4. `fourier-analysis-remote` and `bacteria-game-remote` are checked
   standalone: both bootstrap live, and after the change their
   `remoteEntry.json` shares the same entries as before; fourier's e2e
   passes.
5. The new e2e fails on today's `main` (the fix reverted) and passes with
   the fix.

## Open questions

None.
