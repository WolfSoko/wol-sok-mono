# Plan: legal pages for fourier-analysis.wolsok.de and shader-examples.wolsok.de

Spec: [docs/specs/3355-…](../specs/3355-remote-sites-fourier-analysis-wolsok-de-and-shader-examples-wolsok-de-have-no-legal-pages.md),
issue [#3355](https://github.com/WolfSoko/wol-sok-mono/issues/3355).

## Tasks

1. **Shared footer** (`libs/shared/legal`)
   - Test first: `legal-links.component.spec.ts` renders two links with the
     URLs of `OWNER_LEGAL_PAGES` and the labels "Privacy policy" and
     "Legal notice" inside a `<nav>`.
   - `src/lib/owner-legal-pages.ts` (`OWNER_LEGAL_PAGES`),
     `src/lib/legal-links.component.ts` (`wolsok-legal-links`), exports in
     `src/index.ts`.
   - Commit: `feat(shared-legal): link the owner's legal pages from a footer`.

2. **Footers in the remotes** (`apps/fourier-analysis-remote`,
   `apps/shader-examples-remote`)
   - Test first: an `entry.component.spec.ts` in each `src/app/` that the
     bootstrap component renders the footer links.
   - Add `<wolsok-legal-links />` after `<router-outlet />` in both
     `entry.component.ts`; adjust fourier's grid (`entry.component.scss`) for
     a footer row and drop its leftover `background-color: red`.
   - e2e: each remote's spec checks the two links on its start page.
   - Commit: `feat(fourier-analysis-remote): …` and
     `feat(shader-examples-remote): …` (one commit each).

3. **wolsok.de's legal pages** (`apps/portfolio`)
   - Test first: privacy spec checks the new section (both domains, Firebase
     Authentication, Cloud Firestore, microphone, p5) in German and English;
     impressum spec checks both domains.
   - Edit `privacy.component.html` (intro, section 5, rights → 6, date,
     English summary) and `impressum.component.html` (first line).
   - Commit: `feat(portfolio): cover the experiment sites in the legal pages`.

4. **Checks**: `npx nx format:write`, `npx nx affected -t lint,lint-templates,test,typecheck-specs`,
   production builds of both remotes, the shell and the portfolio, and
   `federation-shared-singletons:test`.
