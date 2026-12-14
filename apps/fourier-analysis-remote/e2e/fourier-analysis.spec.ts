import { test, expect } from '@playwright/test';

test('has title', async ({ page }) => {
  await page.goto('/');

  // Expect h1 to contain a substring.
  expect(await page.locator('h2').innerText()).toContain(
    'Fourier Transformation Examples'
  );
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
