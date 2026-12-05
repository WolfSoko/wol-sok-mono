import { expect as baseExpect, Browser, Page, test } from '@playwright/test';
import { BacteriaGamePo } from './pos/bacteria-game.po';

// Two browser contexts are two devices: two guests of the emulators, who
// meet in a Firestore room and play over a WebRTC data channel on this
// machine. Chromium only - it is the one browser here that connects two
// headless contexts directly, once it shows its local addresses rather than
// mDNS names nobody resolves.
test.skip(
  ({ browserName }) => browserName !== 'chromium',
  'WebRTC between two headless contexts runs in Chromium'
);
test.use({
  launchOptions: { args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] },
});

// Opening a room waits for the guest account, Firestore and the ICE
// candidates: seconds on a busy agent.
const expect = baseExpect.configure({ timeout: 30_000 });

/** A device on the start of a new online game, with the progress it kept. */
async function device(
  browser: Browser,
  progress: object | null = null
): Promise<{ page: Page; po: BacteriaGamePo }> {
  const page = await (await browser.newContext()).newPage();
  if (progress !== null) {
    // Kept on the device before the cloud: the first cloud player adopts it.
    await page.addInitScript(
      ([key, stored]) => {
        if (localStorage.getItem(key) === null) {
          localStorage.setItem(key, stored);
        }
      },
      ['bacteria-game.progress', JSON.stringify(progress)] as const
    );
  }
  const po = new BacteriaGamePo(page);
  await po.goto();
  await po.setUpOnline();
  return { page, po };
}

function lobby(page: Page) {
  return page.locator('feat-lazy-bac-game-online-lobby');
}

/** Two devices connected over a code: the host opened, the guest joined. */
async function connectedPair(
  browser: Browser,
  hostProgress: object | null = null
) {
  const host = await device(browser, hostProgress);
  const guest = await device(browser);

  await host.po.openMatch();
  const code = lobby(host.page).locator('.code');
  await expect(code).toHaveText(/^[A-Z2-9]{6}$/);
  await guest.page
    .getByLabel('Code from a friend')
    .fill((await code.textContent()) ?? '');
  await guest.page.getByRole('button', { name: 'Join' }).click();
  return { host, guest };
}

test('two devices play an online match, and the one left wins', async ({
  browser,
}) => {
  const { host, guest } = await connectedPair(browser);

  await expect(lobby(host.page)).toContainText(/Connected( to .+)? - you play/);
  await expect(lobby(guest.page)).toContainText(
    /Connected( to .+)? - you play/
  );
  // Only the host starts.
  await expect(guest.po.startCta).toHaveCount(0);
  await host.po.startCta.click();

  // Both run the match, each with its own colony as "You" and the other
  // under its player's name.
  for (const { po } of [host, guest]) {
    await expect(po.pauseCta).toBeVisible();
    await expect(
      po.colonyNames.filter({ hasText: /^\s*You\s*$/ })
    ).not.toHaveCount(0);
    await expect(
      po.colonyNames.filter({ hasText: /Player \d{4}/ })
    ).not.toHaveCount(0);
  }
  await host.page.waitForTimeout(2000);

  await guest.po.pauseCta.click();
  await guest.po.quitCta.click();

  await expect(host.po.winner).toContainText(
    'Your opponent is gone - the match is yours.'
  );
});

test('two devices share a room: the guest wishes a level and says ready, the host picks it, before and after a match', async ({
  browser,
}, testInfo) => {
  // A whole match: Meltdown ends after a minute of match time.
  test.setTimeout(300_000);
  const { host, guest } = await connectedPair(browser);
  const shot = (page: Page, name: string) =>
    page.screenshot({ path: testInfo.outputPath(`${name}.png`) });

  for (const { po } of [host, guest]) {
    await expect(po.room.locator('.player')).toHaveCount(2);
    await expect(po.room.locator('.tally')).toHaveText(/0\s*:\s*0/);
  }
  await expect(guest.po.room).toContainText('is choosing the level');

  // The guest wishes a level and says ready; the host sees both.
  await guest.po.pickRoomLevel('Meltdown');
  await expect(guest.po.room.locator('.card-tag')).toHaveText('Your wish');
  await expect(host.po.room.locator('.card-tag')).toHaveText(/wants this$/);
  await expect(host.po.room.locator('.suggests')).toHaveText(
    /suggests Meltdown$/
  );
  await guest.po.readyCta.click();
  await expect(guest.po.readyCta).toHaveAttribute('aria-pressed', 'true');
  await expect(host.po.room.locator('.ready-tag')).toBeVisible();
  await shot(host.page, 'room-host-wish');

  // The host takes the wish: fulfilled, and ready was for the level before.
  await host.po.pickRoomLevel('Meltdown');
  await expect(host.po.room.locator('.next-title')).toHaveText(/Meltdown/);
  await expect(guest.po.room.locator('.next-title')).toHaveText(/Meltdown/);
  for (const { po } of [host, guest]) {
    await expect(po.room.locator('.card-tag')).toHaveCount(0);
    await expect(po.room.locator('.ready-tag')).toHaveCount(0);
  }
  await expect(host.po.room.locator('.suggests')).toHaveCount(0);
  await expect(guest.po.readyCta).toHaveAttribute('aria-pressed', 'false');
  await shot(host.page, 'room-host');
  await shot(guest.page, 'room-guest');

  await host.po.startCta.click();
  for (const { po } of [host, guest]) {
    await expect(po.pauseCta).toBeVisible();
  }

  // Both see the result with the room: one win counted, the host picks on.
  for (const { po } of [host, guest]) {
    await expect(po.winner).toBeVisible({ timeout: 240_000 });
    // One win counted - or none for a draw.
    await expect(po.room.locator('.tally')).toHaveText(
      /^\s*[01]\s*:\s*[01]\s*$/
    );
  }
  await expect(guest.po.room).toContainText('is choosing the level');
  await expect(guest.page.getByRole('button', { name: /^Play / })).toHaveCount(
    0
  );
  await host.po.pickRoomLevel('Petri Dish');
  await expect(guest.po.room.locator('.next-title')).toHaveText(/Petri Dish/);
  await expect(
    host.page.getByRole('button', { name: /Play .*Petri Dish/ })
  ).toBeVisible();
  await shot(host.page, 'result-host');
  await shot(guest.page, 'result-guest');

  // The guest's device goes on the result: the host's result stays the one
  // of an online match, never one against the computer (#3180).
  await guest.page.context().close();
  await expect(host.po.winner).toContainText(
    'The connection to your opponent is gone.'
  );
  await expect(host.po.winner).not.toContainText(/computer/i);
});

test('the host picks the arena for both, and the match plays on in it (#3361)', async ({
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  // Gold on Hourglass opens its arena - to the host only.
  const { host, guest } = await connectedPair(browser, {
    medals: { hourglass: { easy: 'gold' } },
  });
  const border = (page: Page) =>
    page
      .locator('.stage')
      .evaluate((stage) =>
        getComputedStyle(stage).getPropertyValue('--arena-border').trim()
      );
  for (const { po } of [host, guest]) {
    await expect(po.room.locator('.player')).toHaveCount(2);
  }
  const hostArena = guest.po.room.locator('.host-arena');
  await expect(hostArena).toHaveText('Arena: Each level its own');
  await expect(
    guest.po.room.locator('feat-lazy-bac-game-arena-select')
  ).toHaveCount(0);
  const own = await border(guest.page);
  const nextPreview = guest.po.room.locator('.next-preview img');
  await expect(nextPreview).toBeVisible();
  const ownPreview = await nextPreview.getAttribute('src');

  await host.po.room
    .locator('feat-lazy-bac-game-arena-select mat-select')
    .click();
  const option = host.page.getByRole('option', { name: /Hourglass/ });
  await expect(option).toBeEnabled();
  await option.click();

  await expect(hostArena).toHaveText('Arena: Hourglass');
  // The next level's preview is drawn again, in the host's arena.
  await expect.poll(() => nextPreview.getAttribute('src')).not.toBe(ownPreview);
  await expect(nextPreview).toBeVisible();
  await expect.poll(() => border(guest.page)).not.toBe(own);
  const hourglass = await border(guest.page);
  expect(await border(host.page)).toBe(hourglass);
  await host.page.screenshot({ path: testInfo.outputPath('arena-host.png') });
  await guest.page.screenshot({ path: testInfo.outputPath('arena-guest.png') });

  // Another level starts over on its own arena, on both devices.
  const hostSelect = host.po.room.locator('feat-lazy-bac-game-arena-select');
  // The guest's line is read only once it has the level, so it never
  // passes on what it showed for the level before.
  const guestNext = guest.po.room.locator('.next-title');
  await host.po.pickRoomLevel('Corridors');
  await expect(guestNext).toHaveText(/Corridors/);
  await expect(hostArena).toHaveText('Arena: Each level its own');
  await expect(hostSelect).toContainText('Each level its own');
  // Back on Petri Dish, picked before: still its own arena, not Hourglass.
  await host.po.pickRoomLevel('Petri Dish');
  await expect(guestNext).toHaveText(/Petri Dish/);
  await expect(hostSelect).toContainText('Each level its own');
  await expect(hostArena).toHaveText('Arena: Each level its own');
  await expect.poll(() => border(guest.page)).not.toBe(hourglass);
  expect(await border(guest.page)).toBe(await border(host.page));
  await hostSelect.locator('mat-select').click();
  await host.page.getByRole('option', { name: /Hourglass/ }).click();
  await expect(hostArena).toHaveText('Arena: Hourglass');

  // Only the look: the match runs in lockstep on both, in the host's arena.
  await host.po.startCta.click();
  for (const { po } of [host, guest]) {
    await expect(po.pauseCta).toBeVisible();
  }
  await host.page.waitForTimeout(5000);
  for (const { po } of [host, guest]) {
    await expect(po.pauseCta).toBeVisible();
    await expect(po.winner).toHaveCount(0);
  }
  expect(await border(guest.page)).toBe(await border(host.page));
  await guest.page.screenshot({
    path: testInfo.outputPath('arena-match-guest.png'),
  });
});
