# Plan #3418, step 1

1. **`joinSites` and `LegalNoticeComponent`** in `libs/shared/legal/src/lib/`
   (`legal-notice.ts`, `legal-notice.component.ts`, spec first:
   `legal-notice.component.spec.ts`). Export from `src/index.ts`, README
   entry. Test: `npx nx test shared-legal`.
   Commit `feat(shared-legal): add the legal notice's common sections`.
2. **`LegalPageComponent`** (`legal-page.component.ts`, spec checking the
   projection and the token defaults on the element). Export, README.
   Commit `feat(shared-legal): add the legal pages' reading layout`.
3. **portfolio**: impressum template becomes `<wolsok-legal-page>` +
   `<wolsok-legal-notice>`; privacy wrapped in `<wolsok-legal-page>`;
   `legal/legal-page.scss` sets tokens only. Specs: impressum spec stays,
   plus the English privacy link. Build with budgets.
   Commit `refactor(portfolio): render the legal notice from shared-legal`.
4. **angular-examples**: the same; `seo.service.spec.ts` untouched.
   Commit `refactor(angular-examples): render the legal notice from shared-legal`.
5. Compare the rendered text of `/impressum` before and after for both
   apps (text diff of the built pages); `nx format:write`,
   `nx affected -t lint,lint-templates,test,typecheck-specs`.
