import { expect, test } from './fixtures/page-diagnostics';
import {
  AngularExamplesPage,
  type ShellLayout,
} from './po/angular-examples.page';

/**
 * The shell fills the screen height (#3345): the footer (legal links and
 * version number, #3254) sits at the bottom edge on a short page and follows
 * the content on a long one.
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

function expectNear(actual: number, expected: number, what: string): void {
  expect(Math.abs(actual - expected), what).toBeLessThanOrEqual(
    PIXEL_TOLERANCE
  );
}

/** the page leaves room below it, so the test is about the shell, not it */
function expectShortPage(layout: ShellLayout): void {
  const footerHeight = layout.footerBottom - layout.footerTop;
  expect(
    layout.routedPageBottom + footerHeight,
    'the page is no longer shorter than the viewport: pick another short page'
  ).toBeLessThan(layout.viewportHeight);
}

async function expectFooterAtScreenBottom(
  app: AngularExamplesPage
): Promise<void> {
  await expect
    .poll(async () => {
      const layout = await app.shellLayout();
      return (
        Math.abs(layout.footerBottom - layout.viewportHeight) <=
          PIXEL_TOLERANCE && layout.documentHeight <= layout.viewportHeight
      );
    }, 'the footer ends at the bottom edge and nothing scrolls')
    .toBe(true);
}

for (const { name, size, shortPages } of [DESKTOP, MOBILE]) {
  test.describe(`shell height at ${name} width`, () => {
    test.use({ viewport: size });

    for (const shortPage of shortPages) {
      test(`puts the footer at the bottom edge on ${shortPage.path}`, async ({
        page,
      }) => {
        const app = await AngularExamplesPage.open(page, shortPage);
        expectShortPage(await app.shellLayout());

        await expectFooterAtScreenBottom(app);
      });
    }

    test(`lets the footer follow the content on ${LONG_PAGE.path}`, async ({
      page,
    }) => {
      const app = await AngularExamplesPage.open(page, LONG_PAGE);

      const layout = await app.shellLayout();
      expect(layout.documentHeight).toBeGreaterThan(layout.viewportHeight);
      expect(layout.footerTop).toBeGreaterThanOrEqual(
        layout.contentBottom - PIXEL_TOLERANCE
      );
      expectNear(
        layout.footerBottom,
        layout.documentHeight,
        'the footer ends the document'
      );
      expect(layout.innerScroller).toBe(false);
    });
  });
}

test.describe('shell height while the mobile address bar shows and hides', () => {
  test.use({ viewport: MOBILE.size });

  test('keeps the footer at the bottom edge without a scroll', async ({
    page,
  }) => {
    const app = await AngularExamplesPage.open(page, PERFORMANCE_TESTS);

    for (const height of ADDRESS_BAR_HEIGHTS) {
      await page.setViewportSize({ width: MOBILE.size.width, height });
      await expectFooterAtScreenBottom(app);
    }
  });
});
