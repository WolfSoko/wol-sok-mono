import { expect, test } from './fixtures/page-diagnostics';
import { LoadingWavePlaygroundPage } from './po/loading-wave-playground.page';

/** fails to compile, so the shader stage falls back to the 2D canvas */
const BROKEN_FRAGMENT = 'vec4 wsShade(vec2 point) { nope }';

/** every built-in shader, by its label in the playground's picker */
const BUILT_IN_SHADERS = [
  'Ripple',
  'Circuit traces',
  'Data bus',
  'Die scan',
  'Signal trace',
  'Spark front',
];

/** the playground's own example shaders, after the built-in ones */
const EXAMPLE_SHADERS = ['Aurora', 'Rainfall', 'Fireflies', 'Ink bloom'];

/** every variant but Custom, in the picker's order */
const VARIANTS = [...BUILT_IN_SHADERS, ...EXAMPLE_SHADERS];

/** `VARIANT_CYCLE_MS` of the playground's `variant-cycle.ts` */
const VARIANT_CYCLE_MS = 4000;
/** the first step of the cycle, with room for shaders compiling meanwhile */
const CYCLE_STEP_TIMEOUT_MS = 5 * VARIANT_CYCLE_MS;

/** the waves of the small elements card: three buttons, a chip, three spinners */
const SMALL_WAVES = 7;

// CI has no GPU: Chromium draws WebGL2 on SwiftShader, which it offers only when asked
test.use({
  launchOptions: {
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  },
});

test.describe('loading wave playground', () => {
  test.skip(
    ({ browserName }) => browserName !== 'chromium',
    'the shaders are checked on SwiftShader, which only Chromium brings'
  );

  for (const label of VARIANTS) {
    test(`draws the ${label} shader with WebGL`, async ({ page }) => {
      const playground = new LoadingWavePlaygroundPage(page);
      await playground.open();
      // start on the canvas, so only the picked shader's own program says "webgl"
      await playground.applyCustomFragment(BROKEN_FRAGMENT);
      await expect(playground.gpuRenderer).toHaveText('drawn by: canvas');

      await playground.pickShader(label);

      await expect(playground.gpuRenderer).toHaveText('drawn by: webgl');
    });
  }

  test('offers the variants without scrolling, with the small elements above the stages', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const playground = new LoadingWavePlaygroundPage(page);
    await playground.open();

    for (const label of [...VARIANTS, 'Custom']) {
      await expect(playground.variant(label)).toBeInViewport({ ratio: 1 });
    }
    await expect(playground.variant('Ripple')).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(playground.cycleToggle).toBeInViewport({ ratio: 1 });

    const small = await playground.smallElements.boundingBox();
    const stage = await playground.gpuStage.boundingBox();
    expect(small?.y ?? Infinity).toBeLessThan(stage?.y ?? -Infinity);
  });

  test('cycles to the next variant by itself while the toggle is on', async ({
    page,
  }) => {
    const playground = new LoadingWavePlaygroundPage(page);
    await playground.open();

    await expect(playground.variant('Ripple')).toHaveAttribute(
      'aria-selected',
      'true'
    );

    await playground.cycleToggle.click();

    // which variant follows Ripple is not asserted, and the wait has room:
    // compiling a shader on SwiftShader blocks the page for seconds under
    // load, which delays the cycle or lets it pass the next variant unseen
    await expect(playground.pickedVariant).toHaveAccessibleName(
      new RegExp(
        `^(${VARIANTS.filter((label) => label !== 'Ripple').join('|')})$`
      ),
      { timeout: CYCLE_STEP_TIMEOUT_MS }
    );
  });

  test('lays a wave on every small element while loading', async ({ page }) => {
    const playground = new LoadingWavePlaygroundPage(page);
    await playground.open();

    await expect(playground.smallElements.locator('canvas')).toHaveCount(
      SMALL_WAVES
    );
  });

  test('falls back to the 2D canvas for a fragment that does not compile', async ({
    page,
  }) => {
    const playground = new LoadingWavePlaygroundPage(page);
    await playground.open();

    await expect(playground.gpuRenderer).toHaveText('drawn by: webgl');

    await playground.applyCustomFragment(BROKEN_FRAGMENT);

    await expect(playground.gpuRenderer).toHaveText('drawn by: canvas');
  });

  test('opens an example in the custom editor and draws it there', async ({
    page,
  }) => {
    const playground = new LoadingWavePlaygroundPage(page);
    await playground.open();
    await playground.pickShader('Fireflies');

    await playground.editExample.click();

    await expect(playground.variant('Custom')).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(playground.customFragmentText).toContainText('fireflies move');
    await expect(playground.gpuRenderer).toHaveText('drawn by: webgl');
  });

  test('colours the wave with a picked hue and shows it in the options', async ({
    page,
  }) => {
    const playground = new LoadingWavePlaygroundPage(page);
    await playground.open();

    await playground.color('Teal').click();

    await expect(playground.color('Teal')).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(playground.options).toContainText(
      '"color": "light-dark(#00796b, #4db6ac)"'
    );
  });
});
