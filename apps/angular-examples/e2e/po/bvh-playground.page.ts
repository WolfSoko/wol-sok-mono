import { expect, Locator, Page } from '@playwright/test';
import { AngularExamplesPage } from './angular-examples.page';

/** `BVH_SETTINGS_KEY` of the page's settings store */
const SETTINGS_KEY = 'bvh-lab.settings';
/** what the shell fetches of each remote first */
const REMOTE_ENTRY = '/remoteEntry.json';
/** the shell's animated title, where the browser has no GPU; this page uses no WebGL */
const TITLE_WITHOUT_WEBGL = 'Could not create WebGL2 context';
/** building and tracing on a busy machine without a GPU */
const TRACED_TIMEOUT_MS = 45_000;

/** a layer without new rays is drawn well within this */
const DRAW_MS = 300;

/** the BVH playground: its stage, layers, builders and numbers */
export class BvhPlaygroundPage {
  public readonly canvas: Locator;
  /** "WebGPU" or "CPU (WebAssembly)" */
  public readonly rendererBadge: Locator;
  /** why the CPU took over */
  public readonly fallback: Locator;
  public readonly legend: Locator;
  public readonly pixel: Locator;

  /**
   * Script errors since this object was made, except two of the shell's own:
   * the remotes' entries, which its dev server does not serve, and its title.
   */
  public readonly scriptErrors: string[] = [];

  public constructor(private readonly page: Page) {
    page.on('pageerror', (error) => this.scriptErrors.push(error.message));
    page.on('console', (message) => {
      const text = message.text();
      // Chromium names the address in the location, Firefox in the text
      const remoteMissing =
        text.includes(REMOTE_ENTRY) ||
        message.location().url.endsWith(REMOTE_ENTRY);
      if (
        message.type() === 'error' &&
        !remoteMissing &&
        text !== TITLE_WITHOUT_WEBGL
      ) {
        this.scriptErrors.push(text);
      }
    });
    this.canvas = page.getByTestId('bvh-canvas');
    this.rendererBadge = page.getByTestId('renderer-badge');
    this.fallback = page.getByTestId('fallback');
    this.legend = page.getByTestId('legend');
    this.pixel = page.getByTestId('pixel');
  }

  /** Opens the page with these settings stored by an earlier visit. */
  public async open(settings: object = {}): Promise<void> {
    await this.page.addInitScript(
      ([key, value]) => localStorage.setItem(key, value),
      [SETTINGS_KEY, JSON.stringify({ size: 'small', ...settings })] as const
    );
    await AngularExamplesPage.open(this.page, {
      path: '/bvhPlayground',
      ready: 'BVH playground',
    });
  }

  public async chooseBuilder(name: string): Promise<void> {
    await this.page.getByRole('radio', { name, exact: true }).check();
  }

  public async chooseLayer(id: string): Promise<void> {
    await this.page.getByTestId(`layer-${id}`).click();
  }

  public async chooseRenderer(id: 'webgpu' | 'cpu'): Promise<void> {
    await this.page.getByTestId(`renderer-${id}`).click();
  }

  /** The builder's row once its full image is there. */
  public async numbersOf(builder: string): Promise<string[]> {
    const row = this.page.getByTestId(`numbers-${builder}`);
    await expect(row).toBeVisible({ timeout: TRACED_TIMEOUT_MS });
    // the row of a builder tried before is there while its tree is built anew
    await expect(this.page.getByTestId('progress')).toHaveCount(0, {
      timeout: TRACED_TIMEOUT_MS,
    });
    return row.getByRole('cell').allInnerTexts();
  }

  /** Average steps, highest steps and triangle tests, builder by builder. */
  public async numbersOfAll(
    builders: readonly { readonly id: string; readonly name: string }[]
  ): Promise<string[][]> {
    const numbers: string[][] = [];
    for (const { id, name } of builders) {
      await this.chooseBuilder(name);
      numbers.push((await this.numbersOf(id)).slice(0, 3));
    }
    return numbers;
  }

  /** What `read` gives for each layer, once the layer is drawn. */
  public async picturesOf(
    layers: readonly string[],
    read: () => Promise<number[]>
  ): Promise<number[][]> {
    const pictures: number[][] = [];
    for (const layer of layers) {
      // from a layer that is never compared, so there is a change to wait for
      await this.chooseLayer('triangles');
      await this.page.waitForTimeout(DRAW_MS);
      const before = JSON.stringify(await read());
      await this.chooseLayer(layer);
      await expect
        .poll(async () => JSON.stringify(await read()) !== before)
        .toBe(true);
      pictures.push(await read());
    }
    return pictures;
  }

  /** The red, green and blue of the CPU's canvas, pixel by pixel. */
  public canvasColors(): Promise<number[]> {
    return this.canvas.evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas;
      const data = canvas.getContext('2d')?.getImageData(0, 0, width, height);
      return Array.from(data?.data ?? []).filter((_, index) => index % 4 < 3);
    });
  }

  public async averageSteps(builder: string): Promise<number> {
    const [steps] = await this.numbersOf(builder);
    return Number(steps.replace(/,/g, ''));
  }

  public async pointAtMiddle(): Promise<void> {
    await this.page.getByTestId('stage').hover();
  }

  /** The CPU's canvas as a picture to compare. */
  public picture(): Promise<string> {
    return this.canvas.evaluate((canvas: HTMLCanvasElement) =>
      canvas.toDataURL()
    );
  }
}
