# Plan #3201: `servesFolderIndex` and trailing-slash paths

Spec: [docs/specs/3201-…](../specs/3201-spa-cdk-stack-servesfolderindex-passes-trailing-slash-page-entries-that-are-redirected-document-the-path-format.md)

1. **Spec first.** `libs/public/spa-cdk-stack/src/lib/spa/viewer-request.spec.ts`: in `describe('servesFolderIndex')` add trailing-slash cases (`/career/`, `/blog/v1.2/`, `/a.b/c/`, `/career//`) checked against the function with both options (follow the 301's `location` and resolve it), plus `/` stays `true`. Run `nx test spa-cdk-stack`: red for `/blog/v1.2/`.
2. **Fix.** `libs/public/spa-cdk-stack/src/lib/spa/viewer-request.ts`: strip trailing slashes (keep the root `/`) before the dot check; doc comment names the format. Tests green.
3. **Docs.** `libs/public/spa-cdk-stack/README.md`: the format of `servesFolderIndex(path)`.
4. **Checks and commit.** `npx nx format:write`, `npx nx run-many -t test,lint,typecheck-specs -p spa-cdk-stack`; one commit `fix(spa-cdk-stack): ignore trailing slashes in servesFolderIndex` with spec and plan.
