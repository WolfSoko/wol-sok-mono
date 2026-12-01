import { type Page } from '@playwright/test';
import { expect, test } from './fixtures/page-diagnostics';
import { AngularExamplesPage } from './po/angular-examples.page';

/**
 * Every page links the privacy policy and the legal notice from the shell's
 * footer (#3254), on a short page as on a long one.
 * Spec: docs/specs/3254-angular-examples-add-privacy-policy-and-legal-notice-shared-legal.md
 */
const PAGES = [
  { path: '/performanceTests', ready: 'ngrx range reduce' },
  { path: '/home', ready: 'Technologies used' },
];
const LEGAL_PAGES = [
  { link: 'Privacy policy', path: '/privacy', heading: 'Datenschutzerklärung' },
  { link: 'Legal notice', path: '/impressum', heading: 'Impressum' },
];

async function openPage(
  page: Page,
  { path, ready }: { path: string; ready: string }
): Promise<AngularExamplesPage> {
  await page.goto(path);
  const app = new AngularExamplesPage(page);
  await app.waitForAppStart();
  await expect(app.routedPage.getByText(ready).first()).toBeVisible();
  return app;
}

test.describe('legal pages', () => {
  for (const start of PAGES) {
    for (const legal of LEGAL_PAGES) {
      test(`opens the ${legal.link.toLowerCase()} from the footer of ${start.path}`, async ({
        page,
      }) => {
        const app = await openPage(page, start);

        await app.footer.getByRole('link', { name: legal.link }).click();

        await expect(page).toHaveURL(legal.path);
        await expect(
          app.routedPage.getByRole('heading', { level: 1, name: legal.heading })
        ).toBeVisible();
        await expect(page).toHaveTitle(
          `${legal.link} | Angular Examples by wolsok`
        );
      });
    }
  }
});
