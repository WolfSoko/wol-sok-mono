import { type Page } from '@playwright/test';
import { expect, test } from './fixtures/page-diagnostics';
import {
  AngularExamplesPage,
  type ShellLayout,
} from './po/angular-examples.page';

/**
 * The shell fills the screen height (#3345): the version number sits at the
 * bottom edge on a short page and follows the content on a long one.
 * Spec: docs/specs/3345-angular-examples-layout-does-not-fill-the-screen-height-version-number-not-at-the-bottom.md
 */

/** browsers round boxes and scroll heights differently by up to a pixel */
const PIXEL_TOLERANCE = 1;
const LONG_PAGE = { path: '/home', ready: 'Technologies used' };
/**
 * pages that render shorter than the viewport at that size, each with a
 * text that shows once the page has rendered its content
 */
const PERFORMANCE_TESTS = {
  path: '/performanceTests',
  ready: 'ngrx range reduce',
};
const GRAVITY_WORLD = { path: '/gravityWorld', ready: 'Gravity World' };
const DESKTOP = {
  name: 'desktop',
  size: { width: 1280, height: 720 },
  shortPages: [PERFORMANCE_TESTS],
};
const MOBILE = {
  name: 'mobile',
  size: { width: 390, height: 844 },
  shortPages: [PERFORMANCE_TESTS, GRAVITY_WORLD],
};
/**
 * A mobile address bar showing and hiding changes the visible height.
 * Playwright cannot emulate the bar, so a resize stands in for it. A
 * desktop browser resizes vh and dvh alike, so this checks that the footer
 * follows the viewport, not that the unit is dvh.
 */
const ADDRESS_BAR_HEIGHTS = [780, 844, 780];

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

function expectNear(actual: number, expected: number, what: string): void {
  expect(Math.abs(actual - expected), what).toBeLessThanOrEqual(
    PIXEL_TOLERANCE
  );
}

/** the page leaves room below it, so the test is about the shell, not it */
function expectShortPage(layout: ShellLayout): void {
  const versionHeight = layout.versionBottom - layout.versionTop;
  expect(
    layout.routedPageBottom + versionHeight,
    'the page is no longer shorter than the viewport: pick another short page'
  ).toBeLessThan(layout.viewportHeight);
}

async function expectVersionAtScreenBottom(
  app: AngularExamplesPage
): Promise<void> {
  await expect
    .poll(async () => {
      const layout = await app.shellLayout();
      return (
        Math.abs(layout.versionBottom - layout.viewportHeight) <=
          PIXEL_TOLERANCE && layout.documentHeight <= layout.viewportHeight
      );
    }, 'the version number ends at the bottom edge and nothing scrolls')
    .toBe(true);
}

for (const { name, size, shortPages } of [DESKTOP, MOBILE]) {
  test.describe(`shell height at ${name} width`, () => {
    test.use({ viewport: size });

    for (const shortPage of shortPages) {
      test(`puts the version number at the bottom edge on ${shortPage.path}`, async ({
        page,
      }) => {
        const app = await openPage(page, shortPage);
        expectShortPage(await app.shellLayout());

        await expectVersionAtScreenBottom(app);
      });
    }

    test(`lets the version number follow the content on ${LONG_PAGE.path}`, async ({
      page,
    }) => {
      const app = await openPage(page, LONG_PAGE);

      const layout = await app.shellLayout();
      expect(layout.documentHeight).toBeGreaterThan(layout.viewportHeight);
      expect(layout.versionTop).toBeGreaterThanOrEqual(
        layout.contentBottom - PIXEL_TOLERANCE
      );
      expectNear(
        layout.versionBottom,
        layout.documentHeight,
        'the version number ends the document'
      );
      expect(layout.innerScroller).toBe(false);
    });
  });
}

test.describe('shell height while the mobile address bar shows and hides', () => {
  test.use({ viewport: MOBILE.size });

  test('keeps the version number at the bottom edge without a scroll', async ({
    page,
  }) => {
    const app = await openPage(page, PERFORMANCE_TESTS);

    for (const height of ADDRESS_BAR_HEIGHTS) {
      await page.setViewportSize({ width: MOBILE.size.width, height });
      await expectVersionAtScreenBottom(app);
    }
  });
});
