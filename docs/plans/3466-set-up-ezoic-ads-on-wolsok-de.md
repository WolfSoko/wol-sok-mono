# Plan #3466: Set up Ezoic ads on wolsok.de (step 1)

Spec: [docs/specs/3466-set-up-ezoic-ads-on-wolsok-de.md](../specs/3466-set-up-ezoic-ads-on-wolsok-de.md). Branch `3466-set-up-ezoic-ads-on-wolsok-de` off `main`, one PR "Part of #3466". Each task test first; before each commit `npx nx format:write` and the affected project's `lint`, `lint-templates` and `test`.

## Task 1: exact-path redirects in `@wolsok/spa-cdk-stack`

- Files: `libs/public/spa-cdk-stack/src/lib/spa/viewer-request.ts`, `viewer-request.spec.ts`, `spa.construct.ts`, `stack-spa.spec.ts`, the lib's `README.md`.
- Tests first: the source without `redirects` equals today's source byte for byte (snapshot of today's output for all four option combinations); with `redirects` the function, run as its spec runs it, answers `/ads.txt` (with and without query) with a 301 to the target and leaves `/ads.txt/`, `/ADS.txt` and `/other` to the existing rules; the construct refuses a key without a leading `/` and a target that is not `https://`; the stack creates the function for `redirects` alone and names it in the comment.
- Code: `ViewerRequestOptions.redirects`, a `REDIRECTS` literal object at the top of the source (JSON-encoded), checked first in `handler`; `SpaProps.redirects` with validation.
- Commit: `feat(spa-cdk-stack): redirect exact paths from the viewer-request function (#3466)`.

## Task 2: wire the switched-off `/ads.txt` redirect in `portfolio-cdk`

- Files: `apps/portfolio-cdk/src/portfolio.stack.ts`, `portfolio.stack.spec.ts`.
- Tests first: the stack synthesises the same function as before by default; `createPortfolioStack(app, path, { adsTxtRedirect: true })` (test seam) yields the 301 for `/ads.txt` to `ADS_TXT_MANAGER_URL`.
- Code: `ADS_TXT_MANAGER_URL`, `ADS_TXT_REDIRECT_ON = false`, `redirects` passed only when on.
- Commit: `feat(portfolio-cdk): prepare the ads.txt redirect to Ezoic's manager, off (#3466)`.

## Task 3: Ezoic and Gatekeeper replace AdSense in the head

- Files: `apps/portfolio/src/index.html`, `src/app/ad-script.ts` (+ new `ad-script.spec.ts`), `src/app/seo.service.ts`, `src/app/app.component.spec.ts`, `src/app/not-found/not-found.component.ts` (doc comment).
- Tests first: `index.html` has the four `data-ads` scripts in the order of spec D1 as the first scripts of the head, the CMP ones with `data-cfasync="false"` before `src`, no `adsbygoogle.js`, the AdSense meta tag kept; `removeAdScripts` removes every `script[data-ads]`; the existing SeoService tests run on the new selector (kept on `/privacy`, gone on the not-found page).
- Code: the scripts; `AD_SCRIPTS_SELECTOR = 'script[data-ads]'`, `removeAdScripts`.
- Commit: `feat(portfolio): load Ezoic and its Gatekeeper consent instead of AdSense (#3466)`.

## Task 4: placeholders on the home page and in articles

- Files: new `src/app/ads/ezoic.ts` (typed `window.ezstandalone` access, `enqueue`), `ezoic.spec.ts`, `ad-placeholder.component.ts`, `ad-placeholder.component.spec.ts`, `placeholder-ids.ts`; `home/home.component.{ts,html}`, `blog/blog-article.component.ts`; `app.component.spec.ts` (which pages carry a placeholder).
- Tests first: the component renders `ezoic-pub-ad-placeholder-<id>`, pushes `showAds(id)` once after render in the browser and `destroyPlaceholders(id)` on destroy, against the live `ezstandalone` at run time; on the server platform it pushes nothing; home and an article carry exactly one placeholder with their ids, career, blog list, privacy, impressum and not-found none.
- Commit: `feat(portfolio): show Ezoic placeholders on the home page and in blog articles (#3466)`.

## Task 5: "Privacy settings" in the footer

- Files: `src/app/app.component.{html,ts,scss}`, `src/app/ads/ezoic.ts`, `i18n/texts.en.ts`, `i18n/texts.de.ts`, `app.component.spec.ts`.
- Tests first: the footer button reads "Privacy settings" / "Datenschutz-Einstellungen" and calls `ezCMP.generateCMPFromPrivacyCenter` when present; without `ezCMP` a click throws nothing.
- Commit: `feat(portfolio): reopen Ezoic's privacy center from the footer (#3466)`.

## Task 6: privacy policy names Ezoic

- Files: `src/app/privacy/privacy.component.html`, `privacy.component.spec.ts`, `app.routes.ts` (route description).
- Tests first: section 3 (German) holds the approved key sentences and links, the English part holds Ezoic's required wording ("This website uses the services of Ezoic Inc.") and the advertising partners link; "Google AdSense" appears only as a partner; section 5 names Google's address itself.
- Commit: `feat(portfolio): privacy policy names Ezoic and its consent (#3466)`.

## Task 7: docs and checks

- Files: `CLAUDE.md` (portfolio paragraph).
- Run `npx nx affected -t lint,lint-templates,test,build` in the background, and the portfolio's `build` to check budgets and `dist/apps/portfolio/{index,404/index}.html` for acceptance 1–3.
- Commit: `docs: Ezoic on wolsok.de (#3466)`.

## After merge

Watch the CI/CD run on `main`; `curl https://wolsok.de/` for acceptance 12. Set the issue to `status:create-spec` for step 2 (G9), with a comment naming the switch and its condition.
