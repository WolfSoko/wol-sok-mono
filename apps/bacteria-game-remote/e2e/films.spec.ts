import { expect, Page, test } from '@playwright/test';
import { BacteriaGamePo } from './pos/bacteria-game.po';

/*
 * The game's films: the intro at the start, the tutorial before the
 * training's first missions and a new player's first match, the phage
 * strike's as the weapon is bought, and the list on "How to play".
 *
 * The browsers under test differ in what they can play - a build without
 * H.264 decodes none of the films - so each test holds both ways: where
 * the film plays, and where the game lets it go and carries on as if it
 * had been skipped. What a film must never do is stand between the player
 * and the game; "without the films" checks that with the files gone.
 */

// The films come over the network, never from the service worker, and the
// tests watch and block those requests: with a worker in between, a page
// route would not see them all.
test.use({ serviceWorkers: 'block' });

/** A film takes this long at most: to start, to play and its margin. */
const FILM_OVER_MS = 30_000;

/**
 * How long after the light of a purchase has faded a film would be on the
 * screen at the latest: the flash through the colony ends a moment after
 * it, and the film is asked for at once then.
 */
const AFTER_MOMENT_MS = 500;

/**
 * How long the logo page holds once faded in: it stays at least this long
 * by itself, and a tap ends it before.
 */
const LOGO_PAGE_HOLD_MS = 1_500;

/**
 * How long after the logo page came a tap counts: its guard (0.4 s) and a
 * margin.
 */
const LOGO_PAGE_GUARD_OVER_MS = 500;

/**
 * The logo page as the page saw it: when it came and went, in the page's
 * own time, and what it showed as it came. It may come and go within two
 * seconds - at once where the browser cannot play the film - so the page
 * records it rather than a test catching it in passing.
 */
interface LogoPageSeen {
  shown?: number;
  gone?: number;
  title?: string;
  barHidden?: boolean;
}

/** Records in the page how the logo page comes and goes. */
async function recordLogoPage(
  page: Page
): Promise<() => Promise<LogoPageSeen>> {
  await page.addInitScript(() => {
    const seen: LogoPageSeen = {};
    (window as unknown as { logoPage: LogoPageSeen }).logoPage = seen;
    new MutationObserver(() => {
      const splash = document.getElementById('bacteria-game-splash');
      if (!splash?.classList.contains('logo-page')) {
        return;
      }
      if (!splash.classList.contains('done')) {
        if (seen.shown === undefined) {
          seen.shown = performance.now();
          seen.title = splash.querySelector('.title')?.textContent ?? '';
          const bar = splash.querySelector('.bar');
          seen.barHidden =
            bar !== null && getComputedStyle(bar).visibility === 'hidden';
        }
      } else if (seen.shown !== undefined) {
        seen.gone ??= performance.now();
      }
    }).observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
  });
  return () =>
    page.evaluate(
      () => (window as unknown as { logoPage: LogoPageSeen }).logoPage
    );
}

const INTRO_FILE = '**/videos/title-dish.mp4';
const TUTORIAL_FILE = '**/videos/feeding.mp4';
const PHAGE_FILE = '**/videos/phage-strike.mp4';

/**
 * Lets the device hold the progress of a player who has played before -
 * `xp` XP from matches - which the cloud's guest adopts as the game opens.
 */
async function playedBefore(page: Page, xp: number): Promise<void> {
  await page.addInitScript(
    (matchXp) =>
      localStorage.setItem(
        'bacteria-game.progress',
        JSON.stringify({ totals: { matchXp } })
      ),
    xp
  );
}

/** Counts the times the page asks for a film's file from here on. */
function countRequests(page: Page, file: string): () => number {
  const name = file.replace('**', '');
  let count = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === name) {
      count++;
    }
  });
  return () => count;
}

test.describe('the intro', () => {
  test('should open the game and give way to the main menu by itself', async ({
    page,
  }) => {
    const po = new BacteriaGamePo(page, { films: 'all' });
    const intro = page.waitForRequest(INTRO_FILE);

    await po.goto();

    // The film is fetched from the game's own site, with its poster.
    expect(new URL((await intro).url()).pathname).toBe(
      '/videos/title-dish.mp4'
    );
    // Played to its end or let go: the menu is there and can be used.
    await expect(po.film).toHaveCount(0, { timeout: FILM_OVER_MS });
    await expect(po.splash).toHaveCount(0);
    await po.setUp();
    await expect(po.startCta).toBeVisible();
  });

  test('should hand over to the logo page, which gives way to the menu', async ({
    page,
  }) => {
    const po = new BacteriaGamePo(page, { films: 'all' });
    const logoPage = await recordLogoPage(page);
    await po.goto();

    // Watched, skipped or - where the browser cannot play it - failed: the
    // loading screen comes back as the logo page, without its loading bar,
    // and gives way to the menu by itself.
    await expect(page.locator('#bacteria-game-splash')).toHaveCount(0, {
      timeout: FILM_OVER_MS,
    });
    const { shown, gone, title, barHidden } = await logoPage();
    expect(shown).toBeDefined();
    expect(title?.replace(/\s+/g, ' ').trim()).toBe('Bacteria Wars');
    expect(barHidden).toBe(true);
    expect((gone ?? 0) - (shown ?? 0)).toBeGreaterThanOrEqual(
      LOGO_PAGE_HOLD_MS
    );
    await expect(po.film).toHaveCount(0);
    await expect(po.playCta).toBeVisible();
  });

  test('should let a tap take the logo page away at once', async ({ page }) => {
    const po = new BacteriaGamePo(page, { films: 'all' });
    const logoPage = await recordLogoPage(page);
    await po.goto();

    // Past its guard: a tap there counts.
    await page.waitForFunction(
      (guardMs) => {
        const { shown } = (window as unknown as { logoPage: LogoPageSeen })
          .logoPage;
        return shown !== undefined && performance.now() - shown >= guardMs;
      },
      LOGO_PAGE_GUARD_OVER_MS,
      { timeout: FILM_OVER_MS, polling: 'raf' }
    );
    const viewport = page.viewportSize() ?? { width: 0, height: 0 };
    await page.mouse.click(viewport.width / 2, viewport.height / 2);

    await expect(po.splash).toHaveCount(0);
    // The tap took it away, well before its own end (after its hold).
    const { shown = 0, gone = Infinity } = await logoPage();
    expect(gone - shown).toBeLessThan(LOGO_PAGE_HOLD_MS);
    await expect(po.playCta).toBeVisible();
  });

  test('should be skipped with a tap', async ({ page }) => {
    const po = new BacteriaGamePo(page, { films: 'all' });
    await po.goto();
    // The loading screen hands over to the film - or, without one, to the
    // menu.
    await expect(po.splash).toHaveCount(0, { timeout: FILM_OVER_MS });

    await po.skipFilm();

    await po.setUp();
    await expect(po.startCta).toBeVisible();
  });

  test('should be skipped with a key', async ({ page }) => {
    const po = new BacteriaGamePo(page, { films: 'all' });
    await po.goto();
    await expect(po.splash).toHaveCount(0, { timeout: FILM_OVER_MS });

    await expect(async () => {
      await page.keyboard.press('Escape');
      await expect(po.film).toHaveCount(0, { timeout: 1_000 });
    }).toPass({ timeout: FILM_OVER_MS });

    // Escape skipped the film and nothing else: the menu is still open.
    await expect(po.playCta).toBeVisible();
  });

  test('should stay away once it is switched off in the settings', async ({
    page,
  }) => {
    const po = new BacteriaGamePo(page, { films: 'all' });
    await po.goto();
    await expect(po.splash).toHaveCount(0, { timeout: FILM_OVER_MS });
    await po.skipFilm();

    await po.settingsCta.click();
    await po.openSettingsPage('display');
    await page
      .getByRole('switch', { name: 'Open the game with its intro film' })
      .click();
    const requests = countRequests(page, INTRO_FILE);
    await page.reload();

    await po.setUp();
    await expect(po.startCta).toBeVisible();
    expect(requests()).toBe(0);
  });

  test('should not play for a device that asks for less motion', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const po = new BacteriaGamePo(page, { films: 'all' });
    const requests = countRequests(page, INTRO_FILE);

    await po.goto();

    await po.setUp();
    await expect(po.startCta).toBeVisible();
    expect(requests()).toBe(0);
  });
});

test.describe('the tutorial', () => {
  /**
   * Opens the game for a player it knows to be new: the tutorial is for
   * them, and the game holds nobody up while it does not know yet.
   */
  async function openAsNewPlayer(page: Page): Promise<BacteriaGamePo> {
    const po = new BacteriaGamePo(page, { films: 'tutorial' });
    await po.goto();
    await po.whenProfileKnown();
    return po;
  }

  test('should show a new player how to move and eat, then start the first match', async ({
    page,
  }) => {
    const tutorial = page.waitForRequest(TUTORIAL_FILE);
    const po = await openAsNewPlayer(page);
    await po.setUp();

    await po.startCta.click();

    await tutorial;
    await po.skipFilm();
    // The match runs: one seat against the computer.
    await expect(po.boostCta).toBeEnabled({ timeout: FILM_OVER_MS });
    await expect(po.colonyNames).toContainText(['You', 'Computer']);
  });

  test('should start the first match by itself once the film is over', async ({
    page,
  }) => {
    const po = await openAsNewPlayer(page);
    await po.setUp();

    await po.startCta.click();

    await expect(po.boostCta).toBeEnabled({ timeout: FILM_OVER_MS });
  });

  test('should hold no later match up', async ({ page }) => {
    const po = await openAsNewPlayer(page);
    await po.startMatch();
    await po.skipFilm();
    await expect(po.boostCta).toBeEnabled({ timeout: FILM_OVER_MS });
    await po.pauseCta.click();
    await po.quitCta.click();
    // The arena is vaporized first, which takes a few seconds.
    await expect(po.playCta).toBeVisible({ timeout: 30_000 });
    const requests = countRequests(page, TUTORIAL_FILE);

    await po.startMatch();

    await expect(po.boostCta).toBeEnabled({ timeout: FILM_OVER_MS });
    expect(requests()).toBe(0);
  });
});

test.describe('without the films', () => {
  // A device that is offline for the films, as the installed app may be:
  // the service worker keeps the game, not its films.
  test.beforeEach(({ page }) =>
    page.route('**/videos/**', (route) => route.abort())
  );

  test('should open on the main menu and start the first match all the same', async ({
    page,
  }) => {
    const po = new BacteriaGamePo(page, { films: 'all' });

    await po.goto();
    // Known to be new: the tutorial is due, and its file missing too.
    await po.whenProfileKnown();

    await po.startMatch();
    await expect(po.boostCta).toBeEnabled({ timeout: FILM_OVER_MS });
    await expect(po.film).toHaveCount(0);
    await expect(po.colonyNames).toContainText(['You', 'Computer']);
  });

  test('should come back from a film asked for on "How to play"', async ({
    page,
  }) => {
    const po = new BacteriaGamePo(page);
    await po.goto();
    await po.helpCta.click();

    await page.getByRole('button', { name: 'Watch: Move and eat' }).click();

    await expect(po.film).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Films' })).toBeVisible();
  });
});

test('should offer the films to watch again on "How to play"', async ({
  page,
}) => {
  const po = new BacteriaGamePo(page);
  const tutorial = page.waitForRequest(TUTORIAL_FILE);
  await po.goto();
  await po.helpCta.click();

  await expect(
    page.getByRole('button', { name: 'Watch: The petri dish' })
  ).toBeVisible();
  // The victory film waits for the win it rewards.
  await expect(
    page.getByRole('button', { name: /Fight in the bloodstream/ })
  ).toHaveCount(0);

  await page.getByRole('button', { name: 'Watch: Move and eat' }).click();

  await tutorial;
  await po.skipFilm();
  await expect(page.getByRole('heading', { name: 'Films' })).toBeVisible();
});

test.describe('the training', () => {
  /** Opens the training's missions from the main menu. */
  async function openTraining(page: Page): Promise<void> {
    await page.getByRole('button', { name: /^Training/ }).click();
    await expect(page.locator('feat-lazy-bac-game-mission-list')).toBeVisible();
  }

  /** Starts a mission of the list, by its name. */
  async function startMission(
    po: BacteriaGamePo,
    page: Page,
    name: string
  ): Promise<void> {
    await page
      .locator('feat-lazy-bac-game-mission-list .mission')
      .filter({ hasText: name })
      .click();
    // Picking a mission goes on to its briefing, with Start.
    await po.startCta.click();
  }

  test('should play the film before Steer for a player who has played before, and not again before Feed', async ({
    page,
  }) => {
    const po = new BacteriaGamePo(page, { films: 'tutorial' });
    await playedBefore(page, 100);
    const tutorial = page.waitForRequest(TUTORIAL_FILE);
    await po.goto();
    await openTraining(page);

    await startMission(po, page, 'Steer');

    await tutorial;
    await po.skipFilm();
    // The mission runs.
    await expect(po.pauseCta).toBeVisible({ timeout: FILM_OVER_MS });
    await po.pauseCta.click();
    await po.quitCta.click();
    // The arena is vaporized first, which takes a few seconds.
    await expect(po.playCta).toBeVisible({ timeout: 30_000 });
    const requests = countRequests(page, TUTORIAL_FILE);

    await openTraining(page);
    await startMission(po, page, 'Feed');

    await expect(po.pauseCta).toBeVisible({ timeout: FILM_OVER_MS });
    expect(requests()).toBe(0);
  });

  test('should offer the film above the missions it belongs to', async ({
    page,
  }) => {
    const po = new BacteriaGamePo(page);
    await playedBefore(page, 100);
    const tutorial = page.waitForRequest(TUTORIAL_FILE);
    await po.goto();
    await openTraining(page);
    const offer = page.locator(
      'feat-lazy-bac-game-mission-list .missions-film'
    );

    await expect(offer).toContainText('The film to missions 1 and 2.');
    await offer.getByRole('button', { name: 'Watch: Move and eat' }).click();

    await tutorial;
    await po.skipFilm();
    // Back on the list, with every mission still to pick.
    await expect(
      page.locator('feat-lazy-bac-game-mission-list .mission')
    ).toHaveCount(5);
  });
});

test.describe('the phage strike', () => {
  /** Opens the Evolution screen of a player with DNA to spend. */
  async function openEvolution(po: BacteriaGamePo, page: Page): Promise<void> {
    // 1000 XP are 20 strands of DNA: the phage strike costs 14.
    await playedBefore(page, 1000);
    await po.goto();
    await po.whenProfileKnown();
    await page.getByRole('button', { name: /^Evolution/ }).click();
  }

  test('should play its film as the weapon is bought, and leave the weapon owned', async ({
    page,
  }) => {
    const po = new BacteriaGamePo(page);
    const film = page.waitForRequest(PHAGE_FILE);
    await openEvolution(po, page);

    await page.getByRole('button', { name: /^Buy Phage Strike for/ }).click();

    await film;
    await po.skipFilm();
    await expect(
      page.getByRole('button', { name: 'Carry Phage Strike into matches' })
    ).toBeVisible();
    // Owned, the film is among those to watch again.
    await po.backCta.click();
    await po.helpCta.click();
    await expect(
      page.getByRole('button', { name: 'Watch: Phage Strike' })
    ).toBeVisible();
  });

  test('should play no film for another weapon', async ({ page }) => {
    const po = new BacteriaGamePo(page);
    const requests = countRequests(page, PHAGE_FILE);
    await openEvolution(po, page);

    await page.getByRole('button', { name: /^Buy Toxin Bomb for/ }).click();

    await expect(
      page.getByRole('button', { name: 'Carry Toxin Bomb into matches' })
    ).toBeVisible();
    // A film waits for the purchase's own moment: the strands, in the
    // page since the tap, fly, land and burst, and their light fades.
    const moment = page.locator('feat-lazy-bac-game-evolution .fx > *');
    await expect(moment).toHaveCount(0);
    await page.waitForTimeout(AFTER_MOMENT_MS);
    await expect(po.film).toHaveCount(0);
    expect(requests()).toBe(0);
  });

  test('should be bought all the same without its film', async ({ page }) => {
    await page.route('**/videos/**', (route) => route.abort());
    const po = new BacteriaGamePo(page);
    await openEvolution(po, page);

    await page.getByRole('button', { name: /^Buy Phage Strike for/ }).click();

    await expect(
      page.getByRole('button', { name: 'Carry Phage Strike into matches' })
    ).toBeVisible();
    await expect(po.film).toHaveCount(0);
    // The screen is the player's again: the next purchase goes through.
    await page.getByRole('button', { name: /^Buy Toxin Bomb for/ }).click();
    await expect(
      page.getByRole('button', { name: 'Carry Toxin Bomb into matches' })
    ).toBeVisible();
  });
});
