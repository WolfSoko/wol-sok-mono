import { expect, test as base } from './fixtures/page-diagnostics';
import { BvhPlaygroundPage, TRACED_TIMEOUT_MS } from './po/bvh-playground.page';

/** a place on the golden knot in the view the page opens with */
const KNOT = [0.525, 0.485] as const;

/** the page object, and no script error in the page once a test is done */
const test = base.extend<{ bvh: BvhPlaygroundPage }>({
  bvh: async ({ page }, use) => {
    const bvh = new BvhPlaygroundPage(page);
    await use(bvh);
    expect(bvh.scriptErrors).toEqual([]);
  },
});

test.describe('following one ray', () => {
  test('counts the steps of the pixel that was clicked', async ({
    page,
    bvh,
  }) => {
    await bvh.open({ renderer: 'cpu' });
    await bvh.numbersOf('sbvh-2-4');
    const stage = page.getByTestId('stage');
    const box = await stage.boundingBox();
    await page.mouse.move(
      (box?.x ?? 0) + (box?.width ?? 0) * KNOT[0],
      (box?.y ?? 0) + (box?.height ?? 0) * KNOT[1]
    );
    const [, steps, tests] =
      (await bvh.pixel.innerText()).match(/(\d+) steps · (\d+) triangle/) ?? [];
    expect(Number(steps)).toBeGreaterThan(1);

    await bvh.followRayAt(...KNOT);
    await expect(bvh.rayText('a')).toContainText(`of ${steps}:`);
    await page.getByTestId('ray-end').click();
    await expect(bvh.rayText('a')).toContainText(
      `Done after ${steps} steps and ${tests} triangle test`
    );
    expect(await bvh.overlayPixels()).toBeGreaterThan(100);

    await page.getByTestId('ray-close').click();
    await expect(page.getByTestId('ray-bar')).toHaveCount(0);
  });

  test('turns the camera with a drag and starts no ray', async ({
    page,
    bvh,
  }) => {
    await bvh.open({ renderer: 'cpu' });
    await bvh.numbersOf('sbvh-2-4');
    const before = await bvh.picture();
    const box = await page.getByTestId('stage').boundingBox();
    const [x, y] = [(box?.x ?? 0) + 150, (box?.y ?? 0) + 120];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => bvh.picture()).not.toBe(before);
    await expect(page.getByTestId('ray-bar')).toHaveCount(0);
  });

  test('works with the keyboard alone', async ({ page, bvh }) => {
    await bvh.open({ renderer: 'cpu' });
    await bvh.numbersOf('sbvh-2-4');
    await page.getByTestId('follow-middle').press('Enter');
    await expect(bvh.rayText('a')).toContainText('Step 1 of');
    await page.getByTestId('ray-slider').press('ArrowRight');
    await expect(bvh.rayText('a')).toContainText('Step 2 of');
    await page.getByTestId('ray-next').press('Enter');
    await expect(bvh.rayText('a')).toContainText('Step 3 of');
    await page.getByTestId('ray-play').press('Enter');
    await expect(bvh.rayText('a')).not.toContainText('Step 3 of');
    await page.getByTestId('ray-play').press('Enter');
    await page.getByTestId('ray-close').press('Enter');
    await expect(page.getByTestId('ray-bar')).toHaveCount(0);
  });

  for (const { device, viewport } of [
    { device: 'a desktop', viewport: { width: 1440, height: 900 } },
    { device: 'a phone', viewport: { width: 390, height: 844 } },
  ]) {
    test(`races two trees in fullscreen on ${device}`, async ({
      page,
      bvh,
    }) => {
      await page.setViewportSize(viewport);
      await bvh.open({ renderer: 'cpu', compare: true, divider: 0.8 });
      await bvh.numbersOf('sbvh-2-4');
      await page.getByRole('button', { name: 'Fullscreen' }).click();
      await expect(page.getByTestId('toggle-controls')).toBeVisible();
      await bvh.followRayAt(0.4, 0.5);
      await expect(bvh.rayText('b')).toContainText('Step 1 of');

      // the steps stand below the picture, inside the screen
      const stage = await page.getByTestId('stage').boundingBox();
      const bar = await page.getByTestId('ray-bar').boundingBox();
      const bottom = (stage?.y ?? 0) + (stage?.height ?? 0);
      expect(bar?.y).toBeGreaterThanOrEqual(bottom);
      const screen = await page.evaluate(() => innerHeight);
      expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBeLessThanOrEqual(screen);
      expect(stage?.height).toBeGreaterThan(screen * 0.4);

      await page.getByTestId('ray-next').click();
      await expect(bvh.rayText('a')).toContainText('Step 2 of');
      await expect(bvh.rayText('b')).toContainText('Step 2 of');
      await page.getByTestId('ray-end').click();
      await expect(bvh.rayText('a')).toContainText('Done after');
      await expect(bvh.rayText('b')).toContainText('Done after');
    });
  }

  for (const { device, viewport } of [
    { device: 'upright', viewport: { width: 390, height: 844 } },
    { device: 'sideways', viewport: { width: 740, height: 360 } },
  ]) {
    test(`leaves picture and steps usable on a phone held ${device}`, async ({
      page,
      bvh,
      browserName,
    }) => {
      test.skip(
        browserName === 'firefox',
        'Firefox takes the whole screen in fullscreen, never a phone’s size'
      );
      await page.setViewportSize(viewport);
      await bvh.open({ renderer: 'cpu', compare: true });
      await bvh.numbersOf('sbvh-2-4');
      await page.getByRole('button', { name: 'Fullscreen' }).click();
      const toggle = page.getByTestId('toggle-controls');
      await toggle.click();
      await expect(page.getByTestId('tools')).toBeVisible();

      // the drawer makes way for the steps
      await page.getByTestId('follow-middle').click();
      await expect(bvh.rayText('a')).toContainText('Step 1 of');
      await expect(page.getByTestId('tools')).toBeHidden();
      await page.getByTestId('ray-next').click();
      await expect(bvh.rayText('a')).toContainText('Step 2 of');

      const stage = await page.getByTestId('stage').boundingBox();
      expect(stage?.width).toBeGreaterThan(viewport.width * 0.5);
      expect(stage?.height).toBeGreaterThan(viewport.height * 0.4);

      // real clicks: the buttons on the picture are still there
      await toggle.click();
      await expect(page.getByTestId('tools')).toBeVisible();
      await toggle.click();
      await page.getByTestId('ray-close').click();
      await page.getByRole('button', { name: 'Leave fullscreen' }).click();
      await expect(toggle).toHaveCount(0);
    });
  }

  test('comes back to the first view after several rays', async ({
    page,
    bvh,
  }) => {
    await bvh.open({ renderer: 'cpu' });
    await bvh.numbersOf('sbvh-2-4');
    const before = await bvh.picture();
    await bvh.followRayAt(...KNOT);
    await bvh.followRayAt(0.3, 0.6);
    await page.getByTestId('ray-close').click();
    await expect(page.getByTestId('ray-bar')).toHaveCount(0);
    await expect
      .poll(() => bvh.picture(), { timeout: TRACED_TIMEOUT_MS })
      .toBe(before);
  });
});
