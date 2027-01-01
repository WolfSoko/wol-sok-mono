import { expect, test as base } from './fixtures/page-diagnostics';
import { BvhPlaygroundPage } from './po/bvh-playground.page';

/** the page object, and no script error in the page once a test is done */
const test = base.extend<{ bvh: BvhPlaygroundPage }>({
  bvh: async ({ page }, use) => {
    const bvh = new BvhPlaygroundPage(page);
    await use(bvh);
    expect(bvh.scriptErrors).toEqual([]);
  },
});

test.describe('showing the bounding boxes', () => {
  test('draws the boxes of each level over any layer', async ({
    page,
    bvh,
  }) => {
    await bvh.open({ renderer: 'cpu' });
    await bvh.numbersOf('sbvh-2-4');
    await bvh.showBoxes(1);
    await expect(bvh.boxCount).toContainText('2 boxes');
    await expect
      .poll(() => bvh.overlayPixels('box-overlay'))
      .toBeGreaterThan(0);
    const few = await bvh.overlayPixels('box-overlay');

    await page.getByTestId('level').fill('6');
    await expect(bvh.boxCount).toContainText('64 boxes');
    await expect
      .poll(() => bvh.overlayPixels('box-overlay'))
      .toBeGreaterThan(few * 2);

    // what the scene hides is only a hint
    await expect
      .poll(async () => {
        const strong = await bvh.strongOverlayPixels('box-overlay');
        return strong / (await bvh.overlayPixels('box-overlay'));
      })
      .toBeLessThan(0.9);

    await bvh.chooseLayer('steps');
    expect(await bvh.overlayPixels('box-overlay')).toBeGreaterThan(few * 2);
    await page.getByTestId('level').fill('16');
    await expect(bvh.boxCount).toContainText('choose a lower level');
    await expect.poll(() => bvh.overlayPixels('box-overlay')).toBe(0);

    await bvh.toggleBoxes();
    await expect(page.getByTestId('box-overlay')).toBeHidden();
  });

  test('works with the keyboard alone', async ({ page, bvh }) => {
    await bvh.open({ renderer: 'cpu', level: 2 });
    await bvh.numbersOf('sbvh-2-4');
    await page
      .getByRole('switch', { name: 'Show bounding boxes' })
      .press('Space');
    await expect(bvh.boxCount).toContainText('4 boxes');
    await page.getByTestId('level').press('ArrowRight');
    await expect(bvh.boxCount).toContainText('8 boxes');
  });

  for (const { device, viewport } of [
    { device: 'a desktop', viewport: { width: 1440, height: 900 } },
    { device: 'a phone', viewport: { width: 390, height: 844 } },
  ]) {
    test(`compares the boxes of two trees in fullscreen on ${device}`, async ({
      page,
      bvh,
    }) => {
      await page.setViewportSize(viewport);
      await bvh.open({
        renderer: 'cpu',
        compare: true,
        level: 2,
        variants: { b: { builder: 'binned', width: 4, leafLimit: 4 } },
      });
      await bvh.numbersOf('binned-4-4');
      await page.getByRole('button', { name: 'Fullscreen' }).click();
      const toggle = page.getByTestId('toggle-controls');
      await expect(toggle).toBeVisible();
      if ((await toggle.getAttribute('aria-expanded')) === 'false') {
        await toggle.click();
      }
      await bvh.showBoxes(3);
      await expect(bvh.boxCount).toContainText('A 8 boxes');
      await expect(bvh.boxCount).toContainText('B 64 boxes');
      await expect
        .poll(() => bvh.overlayPixels('box-overlay'))
        .toBeGreaterThan(100);
    });
  }
});
