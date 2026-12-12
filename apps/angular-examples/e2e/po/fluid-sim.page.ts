import { expect, Locator, Page } from '@playwright/test';
import { AngularExamplesPage } from './angular-examples.page';

/** `FLUID_SETTINGS_KEY` of the page's settings store */
const SETTINGS_KEY = 'fluid-sim.settings';
/** how Chromium starts the console error of a request that failed */
const FAILED_RESOURCE = 'Failed to load resource';
/** the first frame rate on SwiftShader under load can take this long */
const FIRST_FRAME_RATE_TIMEOUT_MS = 20_000;
/** what the shell fetches of each remote first */
const REMOTE_ENTRY = '/remoteEntry.json';

/** what the canvas shows, measured in the page from one drawn frame */
export interface CanvasPixels {
  /** mean red, green and blue, 0–255 */
  readonly mean: readonly [number, number, number];
  /** share of pixels brighter than the dark background */
  readonly litShare: number;
}

/** the fluid simulation example: its canvas, overlay and settings */
export class FluidSimPage {
  public readonly canvas: Locator;
  /** "WebGPU" or "WebGL2" once a simulation runs */
  public readonly backendBadge: Locator;
  public readonly fps: Locator;
  /** the message shown instead of the fluid when it cannot run */
  public readonly problem: Locator;

  /**
   * Script errors the page reported since this object was made: uncaught
   * errors and `console.error`, except the failed loads of the remotes'
   * entries, since the shell's dev server serves none of the remotes.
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
    this.canvas = page.getByTestId('fluid-canvas');
    this.backendBadge = page.getByTestId('backend-badge');
    this.fps = page.getByTestId('fps');
    this.problem = page.getByTestId('problem');
  }

  /**
   * Stores settings before the page loads, as a visit before would have:
   * the store reads them through `normalizeFluidConfig`, so a partial
   * config keeps the defaults for the rest.
   */
  public async storeSettings(settings: {
    config?: object;
    backend?: string;
  }): Promise<void> {
    await this.page.addInitScript(
      ([key, value]) => {
        if (!sessionStorage.getItem('fluid-sim-e2e-seeded')) {
          localStorage.setItem(key, value);
          sessionStorage.setItem('fluid-sim-e2e-seeded', '1');
        }
      },
      [SETTINGS_KEY, JSON.stringify({ backend: 'auto', ...settings })] as const
    );
  }

  public async open(): Promise<void> {
    await AngularExamplesPage.open(this.page, {
      path: '/fluidSim',
      ready: 'Fluid simulation',
    });
    await expect(this.backendBadge).toHaveText(/WebGPU|WebGL2/);
  }

  /** opens the Quality panel and picks a backend by its label */
  public async chooseBackend(
    label: 'Auto' | 'WebGPU' | 'WebGL2'
  ): Promise<void> {
    const backend = this.page.getByTestId('backend');
    if (!(await backend.isVisible())) {
      await this.page.getByRole('button', { name: 'Quality' }).click();
    }
    // a new backend gets a new canvas: wait until the old one is gone, or
    // the badge may still name the old simulation's backend
    const oldCanvas = await this.canvas.elementHandle();
    await backend.getByRole('radio', { name: label }).click();
    await expect
      .poll(() => oldCanvas.evaluate((canvas) => canvas.isConnected))
      .toBe(false);
    await oldCanvas.dispose();
  }

  /**
   * Waits for the first frame rate the simulation reports: it counts a
   * second of frames first, and SwiftShader on a busy machine draws slowly.
   */
  public async waitForFrameRate(): Promise<void> {
    await expect(this.fps).not.toHaveText('0 fps', {
      timeout: FIRST_FRAME_RATE_TIMEOUT_MS,
    });
  }

  public async setBackground(color: string): Promise<void> {
    await this.page.getByTestId('background').fill(color);
  }

  /** waits until less than `litShare` of the canvas is lit */
  public async waitUntilDark(litShare: number, timeout: number): Promise<void> {
    await expect
      .poll(async () => (await this.pixels()).litShare, { timeout })
      .toBeLessThan(litShare);
  }

  /** drags across the middle of the canvas, left to right, in small moves */
  public async stir(): Promise<void> {
    const box = await this.canvas.boundingBox();
    if (!box) {
      throw new Error('the canvas is not shown');
    }
    const y = box.y + box.height / 2;
    await this.page.mouse.move(box.x + box.width * 0.2, y);
    await this.page.mouse.down();
    for (let step = 1; step <= 20; step++) {
      await this.page.mouse.move(
        box.x + box.width * (0.2 + step * 0.03),
        y + Math.sin(step / 3) * 30
      );
    }
    await this.page.mouse.up();
  }

  /**
   * Reads the canvas right after the simulation drew a frame: an animation
   * frame callback queued now runs after the simulation's own, before the
   * drawing buffer is handed to the compositor, so `drawImage` still sees it.
   * The loop runs only while the stage is on screen, so it scrolls there first.
   */
  public async pixels(): Promise<CanvasPixels> {
    await this.canvas.scrollIntoViewIfNeeded();
    return this.canvas.evaluate(
      (canvas: HTMLCanvasElement) =>
        new Promise<CanvasPixels>((resolve) =>
          requestAnimationFrame(() => {
            const copy = document.createElement('canvas');
            copy.width = canvas.width;
            copy.height = canvas.height;
            const context = copy.getContext('2d');
            if (!context) {
              throw new Error('no 2D context');
            }
            context.drawImage(canvas, 0, 0);
            const { data } = context.getImageData(
              0,
              0,
              copy.width,
              copy.height
            );
            const sum = [0, 0, 0];
            let lit = 0;
            for (let i = 0; i < data.length; i += 4) {
              sum[0] += data[i];
              sum[1] += data[i + 1];
              sum[2] += data[i + 2];
              if (data[i] + data[i + 1] + data[i + 2] > 60) {
                lit++;
              }
            }
            const count = data.length / 4;
            resolve({
              mean: [sum[0] / count, sum[1] / count, sum[2] / count],
              litShare: lit / count,
            });
          })
        )
    );
  }
}
