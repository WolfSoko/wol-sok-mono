import { type Page } from '@playwright/test';
import { expect, test } from './fixtures/page-diagnostics';
import { AngularExamplesPage } from './po/angular-examples.page';

/**
 * The shell fills the screen height (#3345): the version number sits at the
 * bottom edge on a short page and follows the content on a long one.
 * Spec: docs/specs/3345-angular-examples-layout-does-not-fill-the-screen-height-version-number-not-at-the-bottom.md
 */

/** a start of the development build plus the loading screen's fade */
const APP_START_TIMEOUT_MS = 15_000;
const LONG_PAGE = '/home';
/** pages that render shorter than the viewport at that size */
const VIEWPORTS = [
  {
    name: 'desktop',
    size: { width: 1280, height: 720 },
    shortPages: ['/performanceTests'],
  },
  {
    name: 'mobile',
    size: { width: 390, height: 844 },
    shortPages: ['/performanceTests', '/gravityWorld'],
  },
];
const MOBILE = VIEWPORTS[1];
/**
 * A mobile address bar showing and hiding changes the visible height;
 * Playwright cannot emulate the bar, so a resize stands in for it.
 */
const ADDRESS_BAR_HEIGHTS = [780, 844, 780];

async function openPage(
  page: Page,
  path: string
): Promise<AngularExamplesPage> {
  await page.goto(path);
  await expect(page.locator('#app-splash')).toHaveCount(0, {
    timeout: APP_START_TIMEOUT_MS,
  });
  const app = new AngularExamplesPage(page);
  await expect(app.routedPage).toBeAttached();
  return app;
}

async function expectVersionAtScreenBottom(
  app: AngularExamplesPage
): Promise<void> {
  await expect
    .poll(async () => {
      const layout = await app.shellLayout();
      return {
        versionBelowScreenBottom:
          Math.round(layout.versionBottom) - layout.viewportHeight,
        documentScrolls: layout.documentHeight > layout.viewportHeight,
      };
    })
    .toEqual({ versionBelowScreenBottom: 0, documentScrolls: false });
}

for (const { name, size, shortPages } of VIEWPORTS) {
  test.describe(`shell height at ${name} width`, () => {
    test.use({ viewport: size });

    for (const path of shortPages) {
      test(`puts the version number at the bottom edge on ${path}`, async ({
        page,
      }) => {
        const app = await openPage(page, path);

        await expectVersionAtScreenBottom(app);
      });
    }

    test(`lets the version number follow the content on ${LONG_PAGE}`, async ({
      page,
    }) => {
      const app = await openPage(page, LONG_PAGE);
      await expect(app.experimentsTitle.first()).toBeVisible();

      const layout = await app.shellLayout();
      expect(layout.documentHeight).toBeGreaterThan(layout.viewportHeight);
      expect(layout.versionTop).toBeGreaterThanOrEqual(layout.contentBottom);
      expect(Math.round(layout.versionBottom)).toBe(layout.documentHeight);
      expect(layout.innerScroller).toBe(false);
    });
  });
}

test.describe('shell height while the mobile address bar shows and hides', () => {
  test.use({ viewport: MOBILE.size });

  test('keeps the version number at the bottom edge without a scroll', async ({
    page,
  }) => {
    const app = await openPage(page, MOBILE.shortPages[0]);

    for (const height of ADDRESS_BAR_HEIGHTS) {
      await page.setViewportSize({ width: MOBILE.size.width, height });
      await expectVersionAtScreenBottom(app);
    }
  });
});
