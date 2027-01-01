import { Page } from '@playwright/test';
import { expect, test as base } from './fixtures/page-diagnostics';
import { BvhPlaygroundPage } from './po/bvh-playground.page';

/** layers whose pictures cover the hit, the shadow, the counters and the boxes */
const COMPARED_LAYERS = ['final', 'steps', 'level', 'normals'];
/** rounding may move a channel this far, of 255 */
const ROUNDING = 2;
const BUILDERS = [
  { id: 'midpoint', name: 'Midpoint split' },
  { id: 'binned', name: 'Binned SAH' },
  { id: 'sweep', name: 'Full-sweep SAH' },
  { id: 'hploc', name: 'H-PLOC' },
  { id: 'bonsai', name: 'Bonsai' },
  { id: 'optimized', name: 'Bonsai, optimised' },
  { id: 'sbvh', name: 'SBVH (spatial splits)' },
];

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

/**
 * Headless Chromium loses the device when a canvas shows WebGPU, so the page
 * draws into a texture instead, and `window.gpuPicture()` reads it back.
 */
async function drawOffscreen(page: Page): Promise<void> {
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
      let texture: GPUTexture;
      (window as unknown as { gpuPicture: unknown }).gpuPicture = async () => {
        const { device, format } = configuration;
        const { width, height } = texture;
        const bytesPerRow = Math.ceil((width * 4) / 256) * 256;
        const buffer = device.createBuffer({
          size: bytesPerRow * height,
          usage: 0x1 | 0x8, // MAP_READ | COPY_DST
        });
        const encoder = device.createCommandEncoder();
        encoder.copyTextureToBuffer(
          { texture },
          { buffer, bytesPerRow },
          { width, height }
        );
        device.queue.submit([encoder.finish()]);
        await buffer.mapAsync(0x1);
        const bytes = new Uint8Array(buffer.getMappedRange());
        const order = format === 'bgra8unorm' ? [2, 1, 0] : [0, 1, 2];
        const colors: number[] = [];
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            for (const channel of order) {
              colors.push(bytes[y * bytesPerRow + x * 4 + channel]);
            }
          }
        }
        return colors;
      };
      return {
        configure: (given: GPUCanvasConfiguration) => (configuration = given),
        getCurrentTexture: () =>
          (texture = configuration.device.createTexture({
            size: [this.width, this.height],
            format: configuration.format,
            usage: 0x10 | 0x1, // RENDER_ATTACHMENT | COPY_SRC
          })),
      };
    } as typeof original;
  });
}

test('traces and draws the same as the CPU', async ({ page, bvh }) => {
  await drawOffscreen(page);
  await bvh.open({ renderer: 'webgpu' });
  await expect(bvh.rendererBadge).toHaveText('WebGPU');
  const gpuNumbers = await bvh.numbersOfAll(BUILDERS);
  const gpuPictures = await bvh.picturesOf(COMPARED_LAYERS, () =>
    page.evaluate(() =>
      (
        window as unknown as { gpuPicture: () => Promise<number[]> }
      ).gpuPicture()
    )
  );

  await bvh.chooseRenderer('cpu');
  await expect(bvh.rendererBadge).toHaveText('CPU (WebAssembly)');
  // steps, highest steps and triangle tests of every builder
  expect(await bvh.numbersOfAll(BUILDERS)).toEqual(gpuNumbers);
  const cpuPictures = await bvh.picturesOf(COMPARED_LAYERS, () =>
    bvh.canvasColors()
  );

  COMPARED_LAYERS.forEach((layer, index) => {
    const gpu = gpuPictures[index];
    const cpu = cpuPictures[index];
    expect(cpu, layer).toHaveLength(gpu.length);
    const off = cpu.filter(
      (color, at) => Math.abs(color - gpu[at]) > ROUNDING
    ).length;
    expect(off, `${layer}: channels that differ`).toBe(0);
  });
});
