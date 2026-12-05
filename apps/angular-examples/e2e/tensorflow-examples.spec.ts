import { expect, test } from './fixtures/page-diagnostics';
import { APP_START_TIMEOUT_MS } from './po/angular-examples.page';

/**
 * What a chunk whose bare import the import map cannot resolve leaves
 * behind (#3387): es-module-shims rejects the route's lazy import.
 */
const UNRESOLVED_IMPORT = /page error|Unable to resolve specifier/;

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
    await expect(page.locator('.vega-embed').first()).toBeVisible();
    expect(
      pageDiagnostics.filter((line) => UNRESOLVED_IMPORT.test(line))
    ).toEqual([]);
  });

  test('learned digits loads', async ({ page, pageDiagnostics }) => {
    await page.goto('/tensorflowExamples/learnedDigits');

    await expect(
      page.getByText('Deep Neural Network for digit recognition.')
    ).toBeVisible({ timeout: APP_START_TIMEOUT_MS });
    expect(
      pageDiagnostics.filter((line) => UNRESOLVED_IMPORT.test(line))
    ).toEqual([]);
  });
});
