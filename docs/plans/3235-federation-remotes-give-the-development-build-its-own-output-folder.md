# Plan: federation remotes' development output folder (#3235)

Spec: `docs/specs/3235-federation-remotes-give-the-development-build-its-own-output-folder.md`.

1. **Check first (red, not committed yet).** Add
   `tools/ci/federation-dev-output.test.mjs`: find every `project.json` with
   a `@angular-architects/native-federation:build` target without `dev`,
   resolve its `production` and `development` configurations' `target` to
   the Angular build target and that target's merged `outputPath.base`, and
   assert the bases differ and both are named in the `outputs` of the
   Angular target and of the federation target. `npx nx test tools` fails
   for both remotes and passes for the shell.
2. **fourier-analysis-remote.** `apps/fourier-analysis-remote/project.json`:
   `development` `outputPath` `dist/apps/fourier-analysis-remote-dev`, the
   second folder in the `outputs` of `esbuild` and `build`. Check with
   `npx nx show project fourier-analysis-remote --json`. Commit
   `fix(fourier-analysis-remote): give the development build its own folder`.
3. **shader-examples-remote.** The same in
   `apps/shader-examples-remote/project.json`. Commit
   `fix(shader-examples-remote): give the development build its own folder`.
4. **Check and docs.** The test from step 1 now passes; the Native
   Federation section of `CLAUDE.md` names the rule for every federated app
   and the check. Commit
   `test(tools): keep the federated apps' development output apart`.
5. **Spec and plan** in the first commit or their own `docs(tools): …`.
6. **Checks.** `npx nx format:write`,
   `npx nx affected -t lint,lint-templates,test,build`; the local run of
   acceptance 3 (remote dev server up, production build, page still loads,
   production folder intact). Open the PR with `Closes #3235`.
