import { expect, test } from '@playwright/test';

/** What `src/main.ts` logs when the import map cannot resolve a shared bundle. */
const BOOTSTRAP_FAILURE =
  /Failed to (?:initialise native federation|bootstrap the application)/;

/** How long the app gets to show its title before the errors are checked. */
const BOOTSTRAP_TIMEOUT_MS = 15_000;

test('bootstraps on its own and shows the shader examples', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  const title = page.getByText('Some WebGl Shader Examples');
  // Give the app its time first, so a failed bootstrap is reported with the
  // error main.ts logged rather than as a missing title.
  await title.waitFor({ timeout: BOOTSTRAP_TIMEOUT_MS }).catch(() => undefined);

  expect(errors.filter((error) => BOOTSTRAP_FAILURE.test(error))).toEqual([]);
  await expect(title).toBeVisible();
});

test("links wolsok.de's legal pages", async ({ page }) => {
  await page.goto('/');
  const legal = page.getByRole('navigation', { name: 'Legal' });

  await expect(
    legal.getByRole('link', { name: 'Privacy policy' })
  ).toHaveAttribute('href', 'https://wolsok.de/privacy');
  await expect(
    legal.getByRole('link', { name: 'Legal notice' })
  ).toHaveAttribute('href', 'https://wolsok.de/impressum');
});
