import type { BrowserContext, Request } from '@playwright/test';
import { expect, test } from './fixtures/page-diagnostics';
import {
  APP_START_TIMEOUT_MS,
  AngularExamplesPage,
} from './po/angular-examples.page';

/**
 * Bacteria Wars runs only on its own site since #3368: the shell links it in
 * a new tab, sends its old URLs there and loads nothing of it.
 * Spec: docs/specs/3368-angular-examples-stop-hosting-bacteria-wars-bacteria-game-remote-as-a-native-federation-remote.md
 */
const GAME_SITE = 'https://bacteria-wars.wolsok.de';
const GAME_DEV_PORT = '4202';
const HOME = { path: '/home', ready: 'Technologies used' };

/** A request to the game's site or to its dev server (port 4202). */
function isGameRequest(url: string): boolean {
  const { host, port } = new URL(url);
  return host === new URL(GAME_SITE).host || port === GAME_DEV_PORT;
}

/** Answers every request to the game's site here: no test leaves the runner. */
async function interceptGameSite(context: BrowserContext): Promise<void> {
  await context.route(`${GAME_SITE}/**`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Bacteria Wars</title>',
    })
  );
}

test.beforeEach(async ({ context }) => {
  await interceptGameSite(context);
});

test.describe('old shell URLs of the game', () => {
  for (const [shellPath, gameUrl] of [
    ['/bacteriaGame', `${GAME_SITE}/`],
    ['/bacteriaGame/watch/abc?lang=de', `${GAME_SITE}/watch/abc?lang=de`],
    ['/bacteriaGame#friend=xyz', `${GAME_SITE}/#friend=xyz`],
  ]) {
    test(`${shellPath} leads to ${gameUrl}`, async ({ page }) => {
      await page.goto(shellPath, { waitUntil: 'commit' });

      await expect(page).toHaveURL(gameUrl, { timeout: APP_START_TIMEOUT_MS });
    });
  }
});

test('a page load of the shell fetches nothing of the game', async ({
  page,
}) => {
  const requested: string[] = [];
  page.on('request', (request: Request) => requested.push(request.url()));

  await AngularExamplesPage.open(page, HOME);

  const remoteEntries = requested.filter((url) =>
    url.endsWith('/remoteEntry.json')
  );
  // the shell still loads its other remotes, so the check sees remote entries
  expect(remoteEntries.length).toBeGreaterThan(0);
  expect(requested.filter(isGameRequest)).toEqual([]);
});

test.describe('the Bacteria Wars entry', () => {
  test('of the home page opens the game site in a new tab', async ({
    page,
  }) => {
    const app = await AngularExamplesPage.open(page, HOME);
    const link = app.routedPage.getByRole('link', { name: /Bacteria Wars/ });

    await expect(link).toHaveAttribute('href', GAME_SITE);
    await expect(link).toHaveAttribute('target', '_blank');
    const popup = page.waitForEvent('popup');
    await link.click();

    await expect(await popup).toHaveURL(`${GAME_SITE}/`);
    await expect(page).toHaveURL(HOME.path);
  });

  test('of the side navigation links the game site in a new tab', async ({
    page,
  }) => {
    await AngularExamplesPage.open(page, HOME);
    const link = page
      .locator('.navigation-sidenav')
      .getByRole('link', { name: /Bacteria Wars/ });

    await expect(link).toHaveAttribute('href', GAME_SITE);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener');
  });
});
