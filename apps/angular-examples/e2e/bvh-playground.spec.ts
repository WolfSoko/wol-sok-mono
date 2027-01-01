import { expect, test as base } from './fixtures/page-diagnostics';
import { BvhPlaygroundPage } from './po/bvh-playground.page';

const LAYERS = [
  'final',
  'steps',
  'allSteps',
  'tests',
  'level',
  'depth',
  'normals',
  'triangles',
];

/** the page object, and no script error in the page once a test is done */
const test = base.extend<{ bvh: BvhPlaygroundPage }>({
  bvh: async ({ page }, use) => {
    const bvh = new BvhPlaygroundPage(page);
    await use(bvh);
    expect(bvh.scriptErrors).toEqual([]);
  },
});

test.describe('BVH playground on the CPU', () => {
  test('falls back to the CPU without WebGPU and says so', async ({
    page,
    bvh,
  }) => {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'gpu', { value: undefined })
    );
    await bvh.open();
    await expect(bvh.rendererBadge).toHaveText('CPU (WebAssembly)');
    await expect(bvh.fallback).toContainText('WebGPU is not available');
    await bvh.numbersOf('sbvh-2-4');
    await bvh.pointAtMiddle();
    await expect(bvh.pixel).toContainText('steps');
  });

  test('shows a picture of its own for every layer', async ({ bvh }) => {
    await bvh.open({ renderer: 'cpu' });
    await bvh.numbersOf('sbvh-2-4');
    const pictures = new Set<string>();
    for (const layer of LAYERS) {
      await bvh.chooseLayer(layer);
      await expect
        .poll(async () => pictures.has(await bvh.picture()))
        .toBe(false);
      pictures.add(await bvh.picture());
    }
    expect(pictures.size).toBe(LAYERS.length);

    await bvh.chooseLayer('steps');
    await expect(bvh.legend).toContainText('160 or more steps');
  });

  test('counts fewer steps with spatial splits than with bins', async ({
    bvh,
  }) => {
    await bvh.open({ renderer: 'cpu' });
    const sbvh = await bvh.averageSteps('sbvh-2-4');
    await bvh.chooseBuilder('Binned SAH');
    expect(await bvh.averageSteps('binned-2-4')).toBeGreaterThan(2 * sbvh);
    // both stay in the table to compare
    expect(await bvh.averageSteps('sbvh-2-4')).toBe(sbvh);
  });

  for (const { device, viewport, openAtOnce } of [
    {
      device: 'a desktop',
      viewport: { width: 1440, height: 900 },
      openAtOnce: true,
    },
    {
      device: 'a phone',
      viewport: { width: 390, height: 844 },
      openAtOnce: false,
    },
  ]) {
    test(`keeps the controls in fullscreen on ${device}`, async ({
      page,
      bvh,
      browserName,
    }) => {
      test.skip(
        browserName === 'firefox' && !openAtOnce,
        'Firefox takes the whole screen in fullscreen, never a phone’s width'
      );
      await page.setViewportSize(viewport);
      await bvh.open({ renderer: 'cpu' });
      await bvh.numbersOf('sbvh-2-4');
      await page.getByRole('button', { name: 'Fullscreen' }).click();
      const toggle = page.getByTestId('toggle-controls');
      await expect(toggle).toBeVisible();
      const tools = page.getByTestId('tools');
      // the button stays put when the numbers of a pixel come up
      await page.mouse.move(0, 0);
      const place = await toggle.boundingBox();
      await bvh.pointAtMiddle();
      await expect(bvh.pixel).toBeVisible();
      expect(await toggle.boundingBox()).toEqual(place);
      await expect(tools).toBeVisible({ visible: openAtOnce });
      if (!openAtOnce) {
        await toggle.click();
      }

      // one below the other, not on top of each other
      // (a box is null until the drawer is laid out)
      await expect(tools.getByTestId('layer-final')).toBeVisible();
      await expect(tools.getByTestId('compare')).toBeVisible();
      const layers = await tools.getByTestId('layer-final').boundingBox();
      const compare = await tools.getByTestId('compare').boundingBox();
      expect(compare?.y).toBeGreaterThan(layers?.y ?? Infinity);

      // real clicks: a control under something else would not take them
      await bvh.chooseLayer('steps');
      await bvh.chooseWidth(4);
      await bvh.compare();
      await expect(page.getByTestId('label-a')).toContainText('4 boxes');
      await expect(page.getByTestId('label-b')).toContainText('steps', {
        timeout: 45_000,
      });

      await toggle.click();
      await expect(tools).toBeHidden();
      await bvh.dragDividerTo(0.3);
      await expect(page.getByTestId('divider')).toHaveAttribute(
        'aria-valuenow',
        '30'
      );
      await page.getByRole('button', { name: 'Leave fullscreen' }).click();
      await expect(toggle).toHaveCount(0);
      await expect(tools.getByTestId('layer-steps')).toBeVisible();
    });
  }

  test('compares two variants with a divider to drag', async ({
    page,
    bvh,
  }) => {
    await bvh.open({ renderer: 'cpu' });
    await bvh.numbersOf('sbvh-2-4');
    await bvh.compare();
    await bvh.numbersOf('binned-2-4');
    await expect(page.getByTestId('label-a')).toContainText('SBVH');
    await expect(page.getByTestId('label-b')).toContainText('Binned SAH');

    // the same scene on both sides: the final image does not show the divider
    const before = await bvh.picture();
    await bvh.dragDividerTo(0.2);
    const divider = page.getByTestId('divider');
    await expect(divider).toHaveAttribute('aria-valuenow', '20');
    expect(await bvh.picture()).toBe(before);

    // but the steps differ
    await bvh.chooseLayer('steps');
    await expect.poll(() => bvh.picture()).not.toBe(before);
    const steps = await bvh.picture();
    await divider.press('End');
    await expect.poll(() => bvh.picture()).not.toBe(steps);
  });

  test('takes fewer steps with wider nodes', async ({ bvh }) => {
    await bvh.open({ renderer: 'cpu' });
    const two = await bvh.averageSteps('sbvh-2-4');
    await bvh.chooseWidth(4);
    const four = await bvh.averageSteps('sbvh-4-4');
    await bvh.chooseWidth(8);
    const eight = await bvh.averageSteps('sbvh-8-3');
    expect(four).toBeLessThan(two);
    expect(eight).toBeLessThan(four);
  });
});
