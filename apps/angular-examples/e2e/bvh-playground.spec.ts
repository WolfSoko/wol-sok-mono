import { expect, test as base } from './fixtures/page-diagnostics';
import { BvhPlaygroundPage } from './po/bvh-playground.page';

const LAYERS = [
  'final',
  'steps',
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
    await bvh.numbersOf('sbvh');
    await bvh.pointAtMiddle();
    await expect(bvh.pixel).toContainText('steps');
  });

  test('shows a picture of its own for every layer', async ({ bvh }) => {
    await bvh.open({ renderer: 'cpu' });
    await bvh.numbersOf('sbvh');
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
    const sbvh = await bvh.averageSteps('sbvh');
    await bvh.chooseBuilder('Binned SAH');
    expect(await bvh.averageSteps('binned')).toBeGreaterThan(2 * sbvh);
    // both stay in the table to compare
    expect(await bvh.averageSteps('sbvh')).toBe(sbvh);
  });

  test('opens fullscreen with a real click on the stage’s button', async ({
    page,
    bvh,
  }) => {
    await bvh.open({ renderer: 'cpu' });
    await bvh.numbersOf('sbvh');
    await page.getByRole('button', { name: 'Fullscreen' }).click();
    await expect
      .poll(() => page.evaluate(() => document.fullscreenElement !== null))
      .toBe(true);
  });
});
