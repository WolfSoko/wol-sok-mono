# Plan: p5 requests translations from cdn.jsdelivr.net (#3306)

Spec: `docs/specs/3306-fourier-analysis-remote-p5-requests-translations-from-cdn-jsdelivr-net-visitor-ip-to-a-third-party-two-404s.md`.

1. **Lib, test first.** `libs/utils/p5-translations` (project, tsconfigs,
   Jest config, `package.json`, `README.md`, path alias in
   `tsconfig.base.json`, as `libs/utils/browser-storage`):
   `src/lib/skip-p5-translation-download.spec.ts` first (writes `{}` under
   `<language>-<P5_VERSION>` when missing, keeps an existing entry, nothing
   thrown without storage or on a refusing one), then
   `skip-p5-translation-download.ts` and `index.ts`.
2. **Version pin.** `libs/features/lazy/fourier-analysis/src/lib/p5-version.spec.ts`:
   `P5_VERSION` equals the installed p5's version (read from its
   `package.json`: Jest cannot load p5's ES module build); the lib's
   `package.json` names the new lib as a dev dependency.
3. **Call it.** `apps/angular-examples/src/bootstrap.ts` and
   `apps/fourier-analysis-remote/src/bootstrap.ts`: call it with
   `navigator.language` and `deviceStorage()` before `bootstrapApplication`
   (not in `main.ts`: the shared libs resolve only after `initFederation`).
4. **Privacy.** `apps/angular-examples/src/app/legal/privacy/privacy.component.html`:
   the entry in section 3 (and its English summary, if that lists storage);
   its spec checks the bullet.
5. **Checks.** `npx nx format:write`, `npx nx affected -t lint,lint-templates,test,typecheck-specs`,
   both production builds, and a Playwright check per acceptance point 1 and
   2 with `en-US` and `de-DE`, before and after the change.

One commit per step 1-4 (`feat(utils-p5-translations)`,
`test(feat-lazy-fourier-analysis)`, `fix(angular-examples)` with
`fix(fourier-analysis-remote)`, `docs(angular-examples)`), spec and plan in
the first.
