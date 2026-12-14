import { expect, test } from './fixture/home-page-hydrated.fixture';

test.describe('Home', () => {
  test('has title', async ({ homePage }) => {
    await homePage.expectTitleVisible();
  });

  test('explains what to do', async ({ homePage }) => {
    await homePage.expectIntroDescriptionVisible();
  });

  test('offers to share RollaPolla', async ({ homePage }) => {
    await homePage.expectShareLinksVisible();
  });

  // e2e blocks Gatekeeper, so the link falls back to the policy's section
  test('leads "Privacy settings" to the choices when Gatekeeper cannot open', async ({
    homePage,
    page,
  }) => {
    await homePage.expectTitleVisible();
    await page.getByTestId('privacy-settings-link').first().click();

    await expect(page).toHaveURL(/\/privacy#choices$/);
    await expect(page.locator('#choices')).toBeInViewport();
  });
});

test.describe('Server-rendered head', () => {
  for (const path of ['/', '/polls']) {
    test(`loads Ezoic's Gatekeeper first on ${path}`, async ({ request }) => {
      const response = await request.get(path);
      const html = await response.text();
      const head = html.slice(0, html.indexOf('</head>'));

      // the dev server (e2e) puts Vite's client first; production has none
      const sources = [...head.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/gi)]
        .map(([, src]) => src)
        .filter((src) => !src.startsWith('/@vite/'));
      expect(sources.slice(0, 3)).toEqual([
        'https://cmp.gatekeeperconsent.com/min.js',
        'https://the.gatekeeperconsent.com/cmp.min.js',
        'https://www.ezojs.com/ezoic/sa.min.js',
      ]);
      expect(html).not.toMatch(/adsbygoogle|google-adsense-account/);
    });
  }
});
