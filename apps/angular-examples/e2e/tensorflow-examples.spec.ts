import { expect, test } from './fixtures/page-diagnostics';
import { APP_START_TIMEOUT_MS } from './po/angular-examples.page';

/** The page predicts a drawing once the visitor paused this long. */
const DRAWING_DEBOUNCE_MS = 1000;

/**
 * What a lazy chunk that cannot load leaves behind: es-module-shims rejects
 * an import the import map cannot resolve (#3387), the browser one it cannot
 * fetch. Other page errors (say from tfjs picking a backend) are not this
 * test's concern.
 */
const MODULE_LOAD_FAILURE =
  /Unable to resolve specifier|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/;

// Both pages load the lazy chunks that import vega-embed. Training and
// prediction are not waited for: they take long, and need no check here.
test.describe('tensorflow examples', () => {
  test('polynomial regression draws its training data chart', async ({
    page,
    pageDiagnostics,
  }) => {
    await page.goto('/tensorflowExamples/polynomialregression');

    await expect(
      page.getByText('Fitting data to a synthetic curve')
    ).toBeVisible({ timeout: APP_START_TIMEOUT_MS });
    // tfjs starts its backend before the first chart is drawn
    await expect(page.locator('.vega-embed').first()).toBeVisible({
      timeout: APP_START_TIMEOUT_MS,
    });
    expect(
      pageDiagnostics.filter((line) => MODULE_LOAD_FAILURE.test(line))
    ).toEqual([]);
  });

  test('learned digits loads', async ({ page, pageDiagnostics }) => {
    await page.goto('/tensorflowExamples/learnedDigits');

    await expect(
      page.getByText('Deep Neural Network for digit recognition.')
    ).toBeVisible({ timeout: APP_START_TIMEOUT_MS });
    expect(
      pageDiagnostics.filter((line) => MODULE_LOAD_FAILURE.test(line))
    ).toEqual([]);
  });

  test('learned digits predicts no drawing before the network is trained', async ({
    page,
  }) => {
    await page.goto('/tensorflowExamples/learnedDigits');
    const hint = page.getByText('Train the network first, then draw a digit.');
    await expect(hint).toBeVisible({ timeout: APP_START_TIMEOUT_MS });

    const canvas = page.locator('feat-lazy-tensor-app-draw-digit canvas');
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    if (!box) {
      throw new Error('The drawing canvas has no size.');
    }
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + (box.height * 4) / 5, {
      steps: 20,
    });
    await page.mouse.up();
    await page.waitForTimeout(DRAWING_DEBOUNCE_MS * 2);

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText(/^Prediction: /)).toHaveCount(0);
    await expect(hint).toBeVisible();
  });
});
