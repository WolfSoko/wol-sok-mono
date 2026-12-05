import { expect, test } from './fixtures/page-diagnostics';
import { APP_START_TIMEOUT_MS } from './po/angular-examples.page';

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
});
