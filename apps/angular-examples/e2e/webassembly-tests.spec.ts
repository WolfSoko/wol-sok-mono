import { expect, test } from './fixtures/page-diagnostics';
import { APP_START_TIMEOUT_MS } from './po/angular-examples.page';

/** Small enough for the naive recursion to finish at once on a busy worker. */
const FIB_N = 25;
const FIB_OF_N = 75025;
/** A second n, so the memoized result cannot be the first one's. */
const FIB_MEM_N = 30;
const FIB_MEM_OF_N = 832040;

/**
 * What a lazy chunk that cannot load or link leaves behind: a shared bundle
 * without the named export the chunk imports (#3346), a specifier the import
 * map cannot resolve (#3387), or a chunk the browser cannot fetch.
 */
const MODULE_LOAD_FAILURE =
  /does not provide an export named|doesn't provide an export named|Unable to resolve specifier|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/;

// A blank content area was the symptom: the route's chunk failed to link, so
// the page waits for the card and runs both calculations, which needs the
// WebAssembly module instantiated.
test.describe('webassembly tests', () => {
  test('calculates fibonacci with the wasm module', async ({
    page,
    pageDiagnostics,
  }) => {
    await page.goto('/webassemblyTests');

    await expect(
      page.getByText('Calc Fibonacci with wasm compiled from Typescript!')
    ).toBeVisible({ timeout: APP_START_TIMEOUT_MS });
    // A wasm module that failed to load leaves both buttons disabled: fail
    // here, not after a click waited out the whole test timeout.
    const calcFib = page.getByRole('button', { name: 'Calc fibonacci!' });
    await expect(calcFib).toBeEnabled();
    await expect(page.getByText('Error loading WASM module!')).toHaveCount(0);

    await page
      .getByRole('spinbutton', { name: 'n', exact: true })
      .fill(String(FIB_N));
    await calcFib.click();
    await expect(
      page.getByText(`Result for ${FIB_N} is: ${FIB_OF_N}`)
    ).toBeVisible();

    await page
      .getByRole('spinbutton', { name: 'n', exact: true })
      .fill(String(FIB_MEM_N));
    await page.getByRole('button', { name: 'Fibonacci with memoize!' }).click();
    await expect(
      page.getByText(`Result for ${FIB_MEM_N} is: ${FIB_MEM_OF_N}`)
    ).toBeVisible();

    expect(
      pageDiagnostics.filter((line) => MODULE_LOAD_FAILURE.test(line))
    ).toEqual([]);
  });
});
