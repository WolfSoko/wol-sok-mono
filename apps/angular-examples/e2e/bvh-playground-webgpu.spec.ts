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

test.skip(
  ({ browserName }) => browserName !== 'chromium',
  'WebGPU runs on SwiftShader here, which only Chromium brings'
);
// small enough for the CPU to trace the same size, so the numbers compare
test.use({
  viewport: { width: 400, height: 800 },
  launchOptions: {
    args: [
      '--enable-unsafe-webgpu',
      '--enable-features=Vulkan',
      '--use-vulkan=swiftshader',
      '--use-webgpu-adapter=swiftshader',
      '--disable-vulkan-surface',
    ],
  },
});

test('counts the same steps and tests as the CPU', async ({ page, bvh }) => {
  // headless Chromium loses the device when a canvas shows WebGPU, so the
  // page draws into a texture of the same kind instead
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      ...rest: unknown[]
    ) {
      if (kind !== 'webgpu') {
        return original.call(this, kind as '2d', ...(rest as []));
      }
      let configuration: GPUCanvasConfiguration;
      return {
        configure: (given: GPUCanvasConfiguration) => (configuration = given),
        getCurrentTexture: () =>
          configuration.device.createTexture({
            size: [this.width, this.height],
            format: configuration.format,
            usage: 0x10, // RENDER_ATTACHMENT
          }),
      };
    } as typeof original;
  });
  await bvh.open({ renderer: 'webgpu' });
  await expect(bvh.rendererBadge).toHaveText('WebGPU');
  const gpu = await bvh.numbersOf('sbvh');

  await bvh.chooseRenderer('cpu');
  await expect(bvh.rendererBadge).toHaveText('CPU (WebAssembly)');
  const cpu = await bvh.numbersOf('sbvh');

  // average steps, highest steps, average triangle tests
  expect(cpu.slice(0, 3)).toEqual(gpu.slice(0, 3));
});
