import { type Page } from '@playwright/test';
import { expect, test } from './fixtures/page-diagnostics';
import { AngularExamplesPage } from './po/angular-examples.page';

/** the localStorage key of `src/splash/splash.ts`: the shader shown last */
const SPLASH_SHADER_KEY = 'angular-examples.splash-shader';
const SPLASH_SHADERS = [
  'rippleShader',
  'circuitTracesShader',
  'dataBusShader',
  'dieScanShader',
  'signalTraceShader',
  'sparkFrontShader',
];

interface SplashRecord {
  coversViewport: boolean;
  waveDrawn: boolean;
}

/**
 * Records, from the page's first script on, whether the splash covered the
 * viewport at the first paint and whether its wave put a canvas on it.
 */
async function recordSplash(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const record = { coversViewport: false, waveDrawn: false };
    (window as unknown as { splashRecord: typeof record }).splashRecord =
      record;
    document.addEventListener('DOMContentLoaded', () => {
      const splash = document.getElementById('app-splash');
      if (splash === null) {
        return;
      }
      const box = splash.getBoundingClientRect();
      record.coversViewport =
        box.left === 0 &&
        box.top === 0 &&
        box.width === window.innerWidth &&
        box.height === window.innerHeight;
      new MutationObserver(() => {
        record.waveDrawn ||= splash.querySelector('canvas') !== null;
      }).observe(splash, { childList: true, subtree: true });
    });
  });
}

function splashRecord(page: Page): Promise<SplashRecord> {
  return page.evaluate(
    () => (window as unknown as { splashRecord: SplashRecord }).splashRecord
  );
}

/** holds the app's bootstrap chunk back, so the splash has time to draw */
async function delayBootstrap(page: Page): Promise<void> {
  await page.route(/\/bootstrap-[\w-]+\.js$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
}

test.describe('loading screen', () => {
  test('covers the screen with the wave, then leaves the app usable', async ({
    page,
  }) => {
    await recordSplash(page);
    await delayBootstrap(page);

    await page.goto('/');
    const app = new AngularExamplesPage(page);
    await expect(app.mainTitle).toContainText('WolSok');

    await expect(page.locator('#app-splash')).toHaveCount(0);
    const record = await splashRecord(page);
    expect(record.coversViewport).toBe(true);
    expect(record.waveDrawn).toBe(true);
    // nothing covers the app any more: a click reaches the toolbar
    await app.mainTitle.click();
  });

  test('shows another shader on each load', async ({ page }) => {
    const shown: string[] = [];
    await page.goto('/');
    for (let load = 0; load < 4; load++) {
      if (load > 0) {
        await page.reload();
      }
      await expect(page.locator('#app-splash')).toHaveCount(0);
      shown.push(
        (await page.evaluate(
          (key) => localStorage.getItem(key),
          SPLASH_SHADER_KEY
        )) ?? ''
      );
    }

    for (const [load, shader] of shown.entries()) {
      expect(SPLASH_SHADERS).toContain(shader);
      if (load > 0) {
        expect(shader).not.toBe(shown[load - 1]);
      }
    }
  });

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('goes without a fade once the app has rendered', async ({ page }) => {
      await page.goto('/');

      await expect(new AngularExamplesPage(page).mainTitle).toBeVisible();
      await expect(page.locator('#app-splash')).toHaveCount(0);
    });
  });
});
