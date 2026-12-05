# Plan: npm audit high findings in dompurify and tar ([#3364](https://github.com/WolfSoko/wol-sok-mono/issues/3364))

Spec: `docs/specs/3364-nightshift-npm-audit-high-dompurify-tar.md`.

No code changes, so no test of its own: the check is `npm audit` itself,
red on `main` (dompurify listed) and green on the branch.

1. **Baseline.** On `main`, `npm audit --package-lock-only` lists
   `dompurify` as high (13 high in total).
2. **Bump dompurify.** `npm update dompurify --package-lock-only`. Check that
   the lockfile diff is only the `node_modules/dompurify` entry (version
   3.5.1, resolved, integrity matching `npm view dompurify@3.5.1
   dist.integrity`) and that `package.json` is unchanged. `npm audit
   --package-lock-only`: no dompurify finding, 12 high. Commit together with
   spec and plan: `fix(deps): update dompurify to 3.5.1`.
3. **Checks.** `npm ci` on the branch, `npx nx format:check`, `npx nx
   affected -t lint,lint-templates,test,typecheck-specs` against `main` (the
   lockfile is an input of every lint, so a lint run follows).
4. **PR.** Open it against `main` with `Closes #3364`. Close draft PR
   [#3365](https://github.com/WolfSoko/wol-sok-mono/pull/3365)
   as superseded, with a comment linking the new PR. Comment the tar result
   on [#3364](https://github.com/WolfSoko/wol-sok-mono/issues/3364).
5. **Follow-up.** A `follow_up` to the manager: tar stays at 7.5.24 until
   node-gyp, firebase-tools and @mapbox/node-pre-gyp move to tar 8. An
   override would break node-gyp's header download (stream `extract()` gone
   in tar 8) and node-pre-gyp's callback `create()`.
