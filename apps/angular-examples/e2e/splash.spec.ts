import { type Page } from '@playwright/test';
import { expect, test } from './fixtures/page-diagnostics';
import { AngularExamplesPage } from './po/angular-examples.page';

/** the localStorage key of `src/splash/splash.ts`: the shader shown last */
const SPLASH_SHADER_KEY = 'angular-examples.splash-shader';
/**
 * a whole start of the development build plus the fade: Firefox on a busy
 * CI worker takes longer than the 5 s default
 */
const APP_START_TIMEOUT_MS = 15_000;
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

/**
 * Holds Angular's shared core bundle back (`_angular_core.<hash>-dev.js`
 * in development, `_angular_core-<hash>.js` in production), which the app
 * needs and the splash does not, so the splash has time to draw; returns
 * how often it did.
 */
async function delayAngular(page: Page): Promise<() => number> {
  let delayed = 0;
  await page.route(/\/_angular_core[.-][\w-]+\.js$/, async (route) => {
    delayed++;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  return () => delayed;
}

test.describe('loading screen', () => {
  test('covers the screen with the wave, then leaves the app usable', async ({
    page,
  }) => {
    await recordSplash(page);
    const delayed = await delayAngular(page);

    await page.goto('/');
    const app = new AngularExamplesPage(page);
    await expect(app.mainTitle).toContainText('WolSok');

    await expect(page.locator('#app-splash')).toHaveCount(0, {
      timeout: APP_START_TIMEOUT_MS,
    });
    expect(delayed()).toBe(1);
    const record = await splashRecord(page);
    expect(record.coversViewport).toBe(true);
    expect(record.waveDrawn).toBe(true);
    // nothing covers the app any more: a click reaches the toolbar
    await expect(page.locator('app-root')).not.toHaveAttribute('inert');
    await app.mainTitle.click();
  });

  test('shows another shader on each load', async ({ page }) => {
    const shown: string[] = [];
    await page.goto('/');
    for (let load = 0; load < 4; load++) {
      if (load > 0) {
        await page.reload();
      }
      await expect(page.locator('#app-splash')).toHaveCount(0, {
        timeout: APP_START_TIMEOUT_MS,
      });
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
      await expect(page.locator('#app-splash')).toHaveCount(0, {
        timeout: APP_START_TIMEOUT_MS,
      });
    });
  });
});
