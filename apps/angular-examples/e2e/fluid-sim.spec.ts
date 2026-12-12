import { expect, test as base } from './fixtures/page-diagnostics';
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
/**
 * the start splats fade at dye fade 4 within about 20 frames, whatever the
 * frame rate (each frame steps at most 1/30 s): SwiftShader on a busy
 * machine can draw fewer than one frame a second
 */
const FADE_TIMEOUT_MS = 45_000;
/** a still, dark fluid: less than this share of the canvas lit */
const DARK_SHARE = 0.01;
/** stirring lights at least this much more of the canvas */
const STIRRED_SHARE = 0.02;
/** red channel, 0–255, of a canvas showing the red background */
const RED_BACKGROUND = 200;
/** the moving fluid changes the canvas between two looks this far apart */
const LOOK_APART_MS = 1000;

/** the page object, and no script error in the page once a test is done */
const test = base.extend<{ fluid: FluidSimPage }>({
  fluid: async ({ page }, use) => {
    const fluid = new FluidSimPage(page);
    await use(fluid);
    expect(fluid.scriptErrors).toEqual([]);
  },
});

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

  test('runs in real time on the automatic backend', async ({
    page,
    fluid,
  }) => {
    await fluid.open();

    await expect(fluid.problem).toHaveCount(0);
    await fluid.waitForFrameRate();
    const first = await fluid.pixels();
    await page.waitForTimeout(LOOK_APART_MS);
    expect(await fluid.pixels()).not.toEqual(first);
  });

  test('runs on WebGL2 when chosen and keeps the choice after a reload', async ({
    page,
    fluid,
  }) => {
    await fluid.open();

    await fluid.chooseBackend('WebGL2');
    await expect(fluid.backendBadge).toHaveText('WebGL2');
    // the loop pauses while the stage is scrolled away to the Quality panel
    await fluid.canvas.scrollIntoViewIfNeeded();
    await fluid.waitForFrameRate();

    await page.reload();
    await expect(fluid.backendBadge).toHaveText('WebGL2');
  });

  test('stirs the fluid when dragged', async ({ fluid }) => {
    await fluid.storeSettings({ backend: 'webgl2', config: STILL_FLUID });
    await fluid.open();
    await fluid.waitUntilDark(DARK_SHARE, FADE_TIMEOUT_MS);
    const before = await fluid.pixels();

    await fluid.stir();

    const after = await fluid.pixels();
    expect(after.litShare).toBeGreaterThan(before.litShare + STIRRED_SHARE);
  });

  test('applies a setting to the running fluid without a reload', async ({
    fluid,
  }) => {
    await fluid.storeSettings({ backend: 'webgl2', config: STILL_FLUID });
    await fluid.open();
    await fluid.waitUntilDark(DARK_SHARE, FADE_TIMEOUT_MS);

    await fluid.setBackground('#ff0000');

    await expect
      .poll(async () => (await fluid.pixels()).mean[0])
      .toBeGreaterThan(RED_BACKGROUND);
  });
});
