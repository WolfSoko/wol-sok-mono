import { expect, test as base } from './fixtures/page-diagnostics';
import {
  BvhPlaygroundPage,
  PASSES_TIMEOUT_MS,
  TRACED_TIMEOUT_MS,
} from './po/bvh-playground.page';

/** the page object, and no script error in the page once a test is done */
const test = base.extend<{ bvh: BvhPlaygroundPage }>({
  bvh: async ({ page }, use) => {
    const bvh = new BvhPlaygroundPage(page);
    await use(bvh);
    expect(bvh.scriptErrors).toEqual([]);
  },
});
const FULL = { renderer: 'cpu', light: 'full', passes: 8 };

// small, so that the CPU is done with its passes soon
test.use({ viewport: { width: 400, height: 800 } });

test('adds passes up to the limit, and then the picture stands still', async ({
  page,
  bvh,
}) => {
  await bvh.open({ ...FULL, light: 'simple' });
  await bvh.numbersOf('sbvh-2-4');
  const simple = await bvh.picture();
  await page.getByTestId('light-full').click();
  await bvh.allPasses(8);
  const full = await bvh.picture();
  expect(full).not.toBe(simple);
  await page.waitForTimeout(1000);
  expect(await bvh.picture()).toBe(full);

  await page.getByTestId('view-above').click();
  await expect
    .poll(() => bvh.picture(), { timeout: TRACED_TIMEOUT_MS })
    .not.toBe(full);
  await bvh.allPasses(8);
});

test('costs more rays and steps with every bounce', async ({ page, bvh }) => {
  await bvh.open({ ...FULL, bounces: 0 });
  const direct = await bvh.costOf('sbvh-2-4');
  await page.getByTestId('bounces').fill('8');
  await expect
    .poll(async () => (await bvh.costOf('sbvh-2-4')).rays, {
      timeout: TRACED_TIMEOUT_MS,
    })
    .toBeGreaterThan(direct.rays);
  expect((await bvh.costOf('sbvh-2-4')).steps).toBeGreaterThan(direct.steps);
});

test('is darker without the sun, and darker still without the lamps', async ({
  page,
  bvh,
}) => {
  await bvh.open(FULL);
  const brightness = async () => {
    await bvh.allPasses(8);
    const colors = await bvh.canvasColors();
    return colors.reduce((sum, color) => sum + color, 0) / colors.length;
  };
  const both = await brightness();
  await page.getByRole('switch', { name: 'Sun' }).click();
  await expect
    .poll(brightness, { timeout: PASSES_TIMEOUT_MS })
    .toBeLessThan(both - 3);
  const lamps = await brightness();
  await page.getByRole('switch', { name: 'Coloured lamps' }).click();
  await expect
    .poll(brightness, { timeout: PASSES_TIMEOUT_MS })
    .toBeLessThan(lamps - 1);
});

test('goes together with two variants, the boxes and a followed ray', async ({
  page,
  bvh,
}) => {
  await bvh.open({ ...FULL, compare: true });
  await bvh.allPasses(8);
  await bvh.numbersOf('binned-2-4');
  // both sides show the same light, so the divider does not show
  const before = await bvh.canvasColors();
  await bvh.dragDividerTo(0.2);
  await expect(page.getByTestId('divider')).toHaveAttribute(
    'aria-valuenow',
    '20'
  );
  const after = await bvh.canvasColors();
  const different = before.filter((color, at) => color !== after[at]).length;
  expect(different / before.length).toBeLessThan(0.01);

  await bvh.showBoxes(3);
  await expect(bvh.boxCount).toContainText('8 boxes');
  await expect.poll(() => bvh.overlayPixels('box-overlay')).toBeGreaterThan(99);
  await bvh.followRayAt(0.1, 0.5);
  await expect(page.getByTestId('ray-note')).toContainText('not followed');
  await page.getByTestId('ray-close').click();
  await bvh.allPasses(8);
});

test('has its controls in fullscreen on a phone', async ({
  page,
  bvh,
  browserName,
}) => {
  test.skip(
    browserName === 'firefox',
    'Firefox takes the whole screen in fullscreen, never a phone’s width'
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await bvh.open(FULL);
  await bvh.allPasses(8);
  await page.getByRole('button', { name: 'Fullscreen' }).click();
  await page.getByTestId('toggle-controls').click();
  // the panel takes no focus before it is shown
  await expect(page.getByTestId('bounces')).toBeVisible();
  await page.getByTestId('bounces').press('ArrowRight');
  await expect(page.getByTestId('bounces')).toHaveValue('5');
  await page.getByTestId('light-simple').click();
  await expect(page.getByTestId('pass-count')).toHaveCount(0);
});
