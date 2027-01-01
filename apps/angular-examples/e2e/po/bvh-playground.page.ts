import { expect, Locator, Page } from '@playwright/test';
import { AngularExamplesPage } from './angular-examples.page';

/** `BVH_SETTINGS_KEY` of the page's settings store */
const SETTINGS_KEY = 'bvh-lab.settings';
/** what the shell fetches of each remote first */
const REMOTE_ENTRY = '/remoteEntry.json';
/** the shell's animated title, where the browser has no GPU; this page uses no WebGL */
const TITLE_WITHOUT_WEBGL = 'Could not create WebGL2 context';
/** building and tracing on a busy machine without a GPU */
export const TRACED_TIMEOUT_MS = 45_000;
/** 8 passes of two variants: one can take 14 seconds on a busy CI agent */
export const PASSES_TIMEOUT_MS = 180_000;

/** a layer without new rays is drawn well within this */
const DRAW_MS = 300;

/** boxes, leaf, steps, highest steps, box tests, triangle tests, then times */
const STEPS_COLUMN = 2;
const COUNTED_COLUMNS = 6;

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

  /**
   * Opens the page with these settings stored by an earlier visit. The light is
   * the simple one unless a test asks for the full one.
   */
  public async open(settings: object = {}): Promise<void> {
    await this.page.addInitScript(
      ([key, value]) => localStorage.setItem(key, value),
      [
        SETTINGS_KEY,
        JSON.stringify({ size: 'small', light: 'simple', ...settings }),
      ] as const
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

  /** How many boxes each node of the tree holds. */
  public async chooseWidth(width: number): Promise<void> {
    await this.page.getByTestId(`width-${width}`).click();
  }

  /**
   * The row of a variant (builder, boxes per node, leaf limit) once its full
   * image is there.
   */
  public async numbersOf(variant: string): Promise<string[]> {
    const row = this.page.getByTestId(`numbers-${variant}`);
    await expect(row).toBeVisible({ timeout: TRACED_TIMEOUT_MS });
    // the row of a builder tried before is there while its tree is built anew
    await expect(this.page.getByTestId('progress')).toHaveCount(0, {
      timeout: TRACED_TIMEOUT_MS,
    });
    return row.getByRole('cell').allInnerTexts();
  }

  /** What the tracer counted for each builder, without the times. */
  public async countsOfAll(
    builders: readonly { readonly id: string; readonly name: string }[],
    variant: string
  ): Promise<string[][]> {
    const counts: string[][] = [];
    for (const { id, name } of builders) {
      await this.chooseBuilder(name);
      const numbers = await this.numbersOf(`${id}-${variant}`);
      counts.push(numbers.slice(0, COUNTED_COLUMNS));
    }
    return counts;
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
        .poll(async () => JSON.stringify(await read()) !== before, {
          timeout: TRACED_TIMEOUT_MS,
        })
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

  public async averageSteps(variant: string): Promise<number> {
    const steps = (await this.numbersOf(variant))[STEPS_COLUMN];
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

  public async compare(): Promise<void> {
    await this.page
      .getByRole('switch', { name: 'Compare two variants' })
      .click();
    await expect(this.page.getByTestId('divider')).toBeVisible();
  }

  /** Drags the divider to that place, 0–1 across the stage. */
  public async dragDividerTo(place: number): Promise<void> {
    const stage = this.page.getByTestId('stage');
    await stage.scrollIntoViewIfNeeded();
    const box = await stage.boundingBox();
    const grip = await this.page.getByTestId('divider').boundingBox();
    if (!box || !grip) {
      throw new Error('the divider is not shown');
    }
    const y = grip.y + grip.height / 2;
    await this.page.mouse.move(grip.x + grip.width / 2, y);
    await this.page.mouse.down();
    await this.page.mouse.move(box.x + box.width * place, y, { steps: 5 });
    await this.page.mouse.up();
  }

  /** Clicks a place on the picture, 0–1, and waits for the ray's steps. */
  public async followRayAt(x: number, y: number): Promise<void> {
    const stage = this.page.getByTestId('stage');
    await stage.scrollIntoViewIfNeeded();
    const box = await stage.boundingBox();
    if (!box) {
      throw new Error('the stage is not shown');
    }
    await this.page.mouse.click(box.x + box.width * x, box.y + box.height * y);
    await expect(this.rayText('a')).toContainText('Step 1 of', {
      timeout: TRACED_TIMEOUT_MS,
    });
  }

  /** What the ray bar says about the walk of a side. */
  public rayText(side: 'a' | 'b'): Locator {
    return this.page.getByTestId(`ray-text-${side}`);
  }

  /** Draws the boxes of a level and waits until the page counts them. */
  public async showBoxes(level: number): Promise<void> {
    await this.toggleBoxes();
    await expect(this.page.getByTestId('box-overlay')).toBeVisible();
    await this.page.getByTestId('level').fill(String(level));
  }

  public async toggleBoxes(): Promise<void> {
    await this.page
      .getByRole('switch', { name: 'Show bounding boxes' })
      .click();
  }

  /** Waits until every pixel has that many samples of the full light. */
  public async allPasses(count: number): Promise<void> {
    await expect(this.page.getByTestId('pass-count')).toHaveText(
      `Pass ${count} of ${count}`,
      { timeout: PASSES_TIMEOUT_MS }
    );
  }

  /** The rays and the steps of all rays per pixel, as the table says. */
  public async costOf(
    variant: string
  ): Promise<{ readonly rays: number; readonly steps: number }> {
    const numbers = await this.numbersOf(variant);
    const [rays, steps] = numbers
      .slice(COUNTED_COLUMNS, COUNTED_COLUMNS + 2)
      .map((text) => Number(text.replace(/,/g, '')));
    return { rays, steps };
  }

  /** What the page says about the boxes on show. */
  public get boxCount(): Locator {
    return this.page.getByTestId('box-count');
  }

  /** How many of an overlay's pixels have something drawn on them. */
  public overlayPixels(
    overlay: 'ray-overlay' | 'box-overlay' = 'ray-overlay'
  ): Promise<number> {
    return this.pixelsAbove(overlay, 0);
  }

  /** The same without the faint lines of what is hidden. */
  public strongOverlayPixels(overlay: 'box-overlay'): Promise<number> {
    return this.pixelsAbove(overlay, 200);
  }

  /**
   * The share of the box lines' pixels at full strength: about 0.4 when what
   * is hidden is faint, 0.6 when nothing is, since lines have soft edges.
   */
  public async strongShareOfBoxes(): Promise<number> {
    const strong = await this.strongOverlayPixels('box-overlay');
    return strong / (await this.overlayPixels('box-overlay'));
  }

  private pixelsAbove(overlay: string, alpha: number): Promise<number> {
    return this.page
      .getByTestId(overlay)
      .evaluate((canvas: HTMLCanvasElement, least) => {
        const { width, height } = canvas;
        const data = canvas
          .getContext('2d')
          ?.getImageData(0, 0, width, height).data;
        return Array.from(data ?? []).filter(
          (value, index) => index % 4 === 3 && value > least
        ).length;
      }, alpha);
  }
}
