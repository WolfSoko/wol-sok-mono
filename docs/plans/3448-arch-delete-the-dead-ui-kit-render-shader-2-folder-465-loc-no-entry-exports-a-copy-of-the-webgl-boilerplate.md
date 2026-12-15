# Plan #3448: delete the dead `ui-kit/render-shader-2` folder

Spec: [docs/specs/3448-arch-delete-the-dead-ui-kit-render-shader-2-folder-465-loc-no-entry-exports-a-copy-of-the-webgl-boilerplate.md](../specs/3448-arch-delete-the-dead-ui-kit-render-shader-2-folder-465-loc-no-entry-exports-a-copy-of-the-webgl-boilerplate.md)

One PR off `main`. Before the commit run `npx nx format:write` and `npx nx affected -t lint,lint-templates`.

## 1. Delete the folder

- Files: `libs/ui-kit/src/lib/render-shader-2/**` (removed).
- Tests: none new; the deleted spec was the only test of the folder.
- Check: acceptance 2 (`grep`), then `npx nx run-many -t test,lint,typecheck-specs -p ui-kit` (acceptance 3).
- Commit: `refactor(ui-kit): delete the dead render-shader-2 folder` (with spec and plan).

## 2. Builds

- `npx nx affected -t build` locally where time allows, else CI's affected builds on the PR (acceptance 4).

## 3. PR, review, test, merge

- PR against `main` with `Closes #3448`, the acceptance results and the release impact (one redeploy of `ui-kit`'s dependents, unchanged bundles).
- Review by a fresh subagent against the spec, review posted on the PR, `merge` request once CI is green.
