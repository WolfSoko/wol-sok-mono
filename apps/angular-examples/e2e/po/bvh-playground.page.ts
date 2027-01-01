import { expect, Locator, Page } from '@playwright/test';
import { AngularExamplesPage } from './angular-examples.page';

/** `BVH_SETTINGS_KEY` of the page's settings store */
const SETTINGS_KEY = 'bvh-lab.settings';
/** how Chromium starts the console error of a request that failed */
const FAILED_RESOURCE = 'Failed to load resource';
/** what the shell fetches of each remote first */
const REMOTE_ENTRY = '/remoteEntry.json';
/** building and tracing on a busy machine without a GPU */
const TRACED_TIMEOUT_MS = 45_000;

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
   * Script errors since this object was made, except the failed loads of the
   * remotes' entries, since the shell's dev server serves none of them.
   */
  public readonly scriptErrors: string[] = [];

  public constructor(private readonly page: Page) {
    page.on('pageerror', (error) => this.scriptErrors.push(error.message));
    page.on('console', (message) => {
      const remoteMissing =
        message.text().startsWith(FAILED_RESOURCE) &&
        message.location().url.endsWith(REMOTE_ENTRY);
      if (message.type() === 'error' && !remoteMissing) {
        this.scriptErrors.push(message.text());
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
    return row.getByRole('cell').allInnerTexts();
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
