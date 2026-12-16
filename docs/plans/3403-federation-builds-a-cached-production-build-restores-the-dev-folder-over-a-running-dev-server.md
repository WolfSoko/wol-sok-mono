# Plan #3403: Federation builds: one output folder per cached build target

1. **Guard first (red).** `tools/ci/federation-dev-output.test.mjs`: add a
   test per federated app that each file server serves the folder its build
   writes (Nx configuration fallback through `buildTarget` / `dependsOn`,
   `nx:run-commands` and federation targets to the Angular build), and one
   that no build target lists two literal `dist/apps` folders. Run
   `node --test tools/ci/federation-dev-output.test.mjs`: fails on the
   remotes' `serve-static` and on the two-folder outputs.
2. **Remotes.** `apps/fourier-analysis-remote/project.json`,
   `apps/shader-examples-remote/project.json`: `build-federation` and
   `build` production-only (outputs one folder), `serve-static` without
   configurations. Guard green for the remotes.
3. **Shell.** `apps/angular-examples/project.json`: `build-federation` and
   `build` production-only, new `build-federation-dev`, `serve-file`'s
   `development` builds it, `esbuild` outputs `{options.outputPath.base}`.
   Guard green.
4. **Docs.** CLAUDE.md "Native Federation" paragraph on the federation
   build's outputs.
5. **Checks.** `npx nx test tools`, `nx show project` for each app
   (acceptance 1), production builds of the three apps twice next to
   `serve-all` (acceptance 2), `serve-static:development` (acceptance 3),
   the remotes' e2e where the session allows, `nx format:write`,
   `nx affected -t lint,lint-templates`.

One commit per step 1-4 (`test(tools)`, `fix(fourier-analysis-remote)`
covering both remotes is not a valid single scope, so
`fix(shader-examples-remote)` and `fix(fourier-analysis-remote)` separately,
`fix(angular-examples)`, `docs(tools)`), one PR `Closes #3403`.
