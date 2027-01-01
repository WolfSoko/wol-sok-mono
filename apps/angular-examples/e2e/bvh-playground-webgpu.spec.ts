import { Page } from '@playwright/test';
import { expect, test as base } from './fixtures/page-diagnostics';
import { BvhPlaygroundPage, TRACED_TIMEOUT_MS } from './po/bvh-playground.page';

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

/** the GPU's picture, or the CPU's, for each of the compared layers */
const gpuPictures = (page: Page, bvh: BvhPlaygroundPage) =>
  bvh.picturesOf(COMPARED_LAYERS, () =>
    page.evaluate(() =>
      (
        window as unknown as { gpuPicture: () => Promise<number[]> }
      ).gpuPicture()
    )
  );
const cpuPictures = (bvh: BvhPlaygroundPage) =>
  bvh.picturesOf(COMPARED_LAYERS, () => bvh.canvasColors());

const WIDTHS = [
  { width: 2, variant: '2-4' },
  { width: 4, variant: '4-4' },
  { width: 8, variant: '8-3' },
];

for (const { width, variant } of WIDTHS) {
  test(`traces and draws the same as the CPU with ${width} boxes per node`, async ({
    page,
    bvh,
  }) => {
    await drawOffscreen(page);
    await bvh.open({ renderer: 'webgpu' });
    await expect(bvh.rendererBadge).toHaveText('WebGPU');
    await bvh.chooseWidth(width);
    const gpuCounts = await bvh.countsOfAll(BUILDERS, variant);
    const gpu = await gpuPictures(page, bvh);

    await bvh.chooseRenderer('cpu');
    await expect(bvh.rendererBadge).toHaveText('CPU (WebAssembly)');
    expect(await bvh.countsOfAll(BUILDERS, variant)).toEqual(gpuCounts);
    expectSamePictures(await cpuPictures(bvh), gpu);
  });
}

test('draws the split view the same as the CPU', async ({ page, bvh }) => {
  await drawOffscreen(page);
  await bvh.open({
    renderer: 'webgpu',
    compare: true,
    divider: 0.3,
    variants: {
      a: { builder: 'hploc', width: 8 },
      b: { builder: 'sweep', width: 4 },
    },
  });
  await bvh.numbersOf('hploc-8-3');
  await bvh.numbersOf('sweep-4-4');
  const gpu = await gpuPictures(page, bvh);
  await bvh.chooseRenderer('cpu');
  await expect(bvh.rendererBadge).toHaveText('CPU (WebAssembly)');
  await bvh.numbersOf('hploc-8-3');
  await bvh.numbersOf('sweep-4-4');
  expectSamePictures(await cpuPictures(bvh), gpu);
});

test('follows a ray with WebGPU, and keeps it on the CPU', async ({
  page,
  bvh,
}) => {
  await drawOffscreen(page);
  await bvh.open({ renderer: 'webgpu' });
  await expect(bvh.rendererBadge).toHaveText('WebGPU');
  await bvh.numbersOf('sbvh-2-4');
  await bvh.followRayAt(0.5, 0.5);
  await page.getByTestId('ray-next').click();
  await expect(bvh.rayText('a')).toContainText('Step 2 of');
  const onGpu = await bvh.rayText('a').innerText();
  expect(await bvh.overlayPixels()).toBeGreaterThan(100);

  await bvh.chooseRenderer('cpu');
  await expect(bvh.rendererBadge).toHaveText('CPU (WebAssembly)');
  await expect(bvh.rayText('a')).toHaveText(onGpu, {
    timeout: TRACED_TIMEOUT_MS,
  });
});

test('hides the same lines of the bounding boxes as the CPU', async ({
  page,
  bvh,
}) => {
  await drawOffscreen(page);
  await bvh.open({ renderer: 'webgpu', boxes: true, level: 6 });
  await expect(bvh.rendererBadge).toHaveText('WebGPU');
  await bvh.numbersOf('sbvh-2-4');
  await expect(bvh.boxCount).toContainText('64 boxes');
  const onGpu = await bvh.strongOverlayPixels('box-overlay');
  expect(onGpu).toBeGreaterThan(100);
  expect(await bvh.strongShareOfBoxes()).toBeLessThan(0.5);

  await bvh.chooseRenderer('cpu');
  await expect(bvh.rendererBadge).toHaveText('CPU (WebAssembly)');
  await bvh.numbersOf('sbvh-2-4');
  await expect.poll(() => bvh.strongOverlayPixels('box-overlay')).toBe(onGpu);
});

/** after this a chosen view has replaced the one before */
const DRAG_REST_MS = 1000;
const BLOCK = 16;
/**
 * Rounding sends a few paths another way, so single pixels may differ: the
 * average of a block may not, by more than 0.02, and the whole picture not by
 * more than 0.002, of 255.
 */
const BLOCK_TOLERANCE = 0.02 * 255;
const PICTURE_TOLERANCE = 0.002 * 255;

/** the average of each channel over blocks of pixels */
function blocksOf(colors: number[], width: number): number[] {
  const height = colors.length / 3 / width;
  const sums: number[] = [];
  for (let y = 0; y + BLOCK <= height; y += BLOCK) {
    for (let x = 0; x + BLOCK <= width; x += BLOCK) {
      for (let channel = 0; channel < 3; channel++) {
        let sum = 0;
        for (let index = 0; index < BLOCK * BLOCK; index++) {
          const pixel =
            (y + Math.floor(index / BLOCK)) * width + x + (index % BLOCK);
          sum += colors[pixel * 3 + channel];
        }
        sums.push(sum / BLOCK / BLOCK);
      }
    }
  }
  return sums;
}

for (const { width, builder, view, bounces } of [
  { width: 2, builder: 'sbvh', view: 'knot', bounces: 5 },
  { width: 4, builder: 'hploc', view: 'aisle', bounces: 8 },
  { width: 8, builder: 'binned', view: 'above', bounces: 3 },
]) {
  test(`gives the same full light as the CPU with ${width} boxes per node`, async ({
    page,
    bvh,
  }) => {
    await drawOffscreen(page);
    const passes = 8;
    await bvh.open({
      renderer: 'webgpu',
      light: 'full',
      passes,
      bounces,
      variants: { a: { builder, width } },
    });
    await expect(bvh.rendererBadge).toHaveText('WebGPU');
    await page.getByTestId(`view-${view}`).click();
    await page.waitForTimeout(DRAG_REST_MS);
    await bvh.allPasses(passes);
    const variant = `${builder}-${width}-${width === 8 ? 3 : 4}`;
    const gpuCost = await bvh.costOf(variant);
    const read = () =>
      page.evaluate(() =>
        (
          window as unknown as { gpuPicture: () => Promise<number[]> }
        ).gpuPicture()
      );
    const gpu = await read();

    await bvh.chooseRenderer('cpu');
    await expect(bvh.rendererBadge).toHaveText('CPU (WebAssembly)');
    await bvh.allPasses(passes);
    const cpu = await bvh.canvasColors();
    const cost = await bvh.costOf(variant);
    expect(Math.abs(cost.rays - gpuCost.rays)).toBeLessThan(0.11);
    expect(Math.abs(cost.steps / gpuCost.steps - 1)).toBeLessThan(0.02);

    const size = await bvh.canvas.evaluate((c: HTMLCanvasElement) => c.width);
    expect(cpu).toHaveLength(gpu.length);
    const ofCpu = blocksOf(cpu, size);
    const off = blocksOf(gpu, size).map((color, at) =>
      Math.abs(color - ofCpu[at])
    );
    expect(off.length).toBeGreaterThan(200);
    expect(Math.max(...off)).toBeLessThan(BLOCK_TOLERANCE);
    const mean = (colors: number[]) =>
      colors.reduce((sum, color) => sum + color, 0) / colors.length;
    expect(Math.abs(mean(gpu) - mean(cpu))).toBeLessThan(PICTURE_TOLERANCE);
  });
}

test('leaves the GPU alone after the last pass', async ({ page, bvh }) => {
  await drawOffscreen(page);
  await page.addInitScript(() => {
    const counted = window as unknown as { submissions: number };
    counted.submissions = 0;
    const { submit } = GPUQueue.prototype;
    GPUQueue.prototype.submit = function (...buffers) {
      counted.submissions++;
      return submit.apply(this, buffers);
    };
  });
  const submissions = () =>
    page.evaluate(
      () => (window as unknown as { submissions: number }).submissions
    );
  await bvh.open({ renderer: 'webgpu', light: 'full', passes: 8 });
  await bvh.allPasses(8);
  await bvh.numbersOf('sbvh-2-4');
  await page.waitForTimeout(500);
  const before = await submissions();
  expect(before).toBeGreaterThan(8 * 5);
  await page.waitForTimeout(1500);
  expect(await submissions()).toBe(before);

  await page.getByTestId('view-above').click();
  await expect.poll(submissions).toBeGreaterThan(before);
  await bvh.allPasses(8);
});

function expectSamePictures(cpu: number[][], gpu: number[][]): void {
  COMPARED_LAYERS.forEach((layer, index) => {
    expect(cpu[index], layer).toHaveLength(gpu[index].length);
    const off = cpu[index].filter(
      (color, at) => Math.abs(color - gpu[index][at]) > ROUNDING
    ).length;
    expect(off, `${layer}: channels that differ`).toBe(0);
  });
}
