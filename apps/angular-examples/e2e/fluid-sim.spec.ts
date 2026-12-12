import { expect, test } from './fixtures/page-diagnostics';
import { FluidSimPage } from './po/fluid-sim.page';

/**
 * A dark, still fluid: no ambient splats, dye fading fast and no shading,
 * so a few seconds after the start splats the canvas is the background and
 * only the test's own stirring lights it.
 */
const STILL_FLUID = {
  ambientSplatRate: 0,
  dyeDissipation: 4,
  shading: false,
  background: '#000000',
};
/** the start splats fade at dye fade 4 within this time */
const FADE_MS = 3000;

// CI has no GPU: Chromium draws WebGL2 on SwiftShader, which it offers only when asked
test.use({
  launchOptions: {
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  },
});

test.describe('fluid simulation', () => {
  test.skip(
    ({ browserName }) => browserName !== 'chromium',
    'the simulation is checked on SwiftShader, which only Chromium brings'
  );

  test('runs in real time on the automatic backend', async ({ page }) => {
    const fluid = new FluidSimPage(page);
    await fluid.open();

    await expect(fluid.problem).toHaveCount(0);
    await expect(fluid.fps).not.toHaveText('0 fps');
  });

  test('runs on WebGL2 when chosen and keeps the choice after a reload', async ({
    page,
  }) => {
    const fluid = new FluidSimPage(page);
    await fluid.open();

    await fluid.chooseBackend('WebGL2');
    await expect(fluid.backendBadge).toHaveText('WebGL2');
    // the loop pauses while the stage is scrolled away to the Quality panel
    await fluid.canvas.scrollIntoViewIfNeeded();
    await expect(fluid.fps).not.toHaveText('0 fps');

    await page.reload();
    await expect(fluid.backendBadge).toHaveText('WebGL2');
  });

  test('stirs the fluid when dragged', async ({ page }) => {
    const fluid = new FluidSimPage(page);
    await fluid.storeSettings({ backend: 'webgl2', config: STILL_FLUID });
    await fluid.open();
    await page.waitForTimeout(FADE_MS);
    const before = await fluid.pixels();

    await fluid.stir();

    const after = await fluid.pixels();
    expect(before.litShare).toBeLessThan(0.01);
    expect(after.litShare).toBeGreaterThan(before.litShare + 0.02);
  });

  test('applies a setting to the running fluid without a reload', async ({
    page,
  }) => {
    const fluid = new FluidSimPage(page);
    await fluid.storeSettings({ backend: 'webgl2', config: STILL_FLUID });
    await fluid.open();
    await page.waitForTimeout(FADE_MS);

    await fluid.setBackground('#ff0000');

    await expect
      .poll(async () => (await fluid.pixels()).mean[0])
      .toBeGreaterThan(200);
  });
});
