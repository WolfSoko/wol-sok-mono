import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  CreateFluidSimulationOptions,
  FluidBackendKind,
  FluidConfig,
  FluidUnsupportedError,
} from '@wolsok/feat-shared-fluid-sim';
import { KeyValueStorage } from '@wolsok/utils-browser-storage';
import { FLUID_DEVICE, FLUID_SETTINGS_STORAGE } from './fluid-settings.store';
import {
  FLUID_SIMULATION_FACTORY,
  FluidSimulationHandle,
} from './fluid-simulation-factory';
import { FluidSimComponent } from './fluid-sim.component';

class FakeSimulation implements FluidSimulationHandle {
  public readonly updates: Partial<FluidConfig>[] = [];
  public running = false;
  public destroyed = false;
  public splats = 0;

  public constructor(
    public readonly backendKind: FluidBackendKind,
    public readonly options: CreateFluidSimulationOptions
  ) {}

  public updateConfig(change: Partial<FluidConfig>): void {
    this.updates.push(change);
  }
  public start(): void {
    this.running = true;
  }
  public stop(): void {
    this.running = false;
  }
  public destroy(): void {
    this.destroyed = true;
    this.running = false;
  }
  public randomSplats(count: number): void {
    this.splats += count;
  }
  public addSplat(): void {
    this.splats++;
  }
  public burst(): void {
    this.splats++;
  }
}

function memoryStorage(): KeyValueStorage {
  const entries = new Map<string, string>();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => void entries.set(key, value),
    removeItem: (key) => void entries.delete(key),
  };
}

interface Setup {
  fixture: ComponentFixture<FluidSimComponent>;
  created: FakeSimulation[];
  canvases: HTMLCanvasElement[];
  /** the options of every creation, pending ones included */
  requested: CreateFluidSimulationOptions[];
}

async function setUp(
  fail?: (options: CreateFluidSimulationOptions) => Error | undefined,
  ready: Promise<void> = Promise.resolve()
): Promise<Setup> {
  const created: FakeSimulation[] = [];
  const canvases: HTMLCanvasElement[] = [];
  const requested: CreateFluidSimulationOptions[] = [];
  TestBed.configureTestingModule({
    imports: [FluidSimComponent],
    providers: [
      { provide: FLUID_SETTINGS_STORAGE, useValue: memoryStorage() },
      {
        provide: FLUID_DEVICE,
        useValue: { coarsePointer: false, screenShortSide: 1080 },
      },
      {
        provide: FLUID_SIMULATION_FACTORY,
        useValue: async (
          canvas: HTMLCanvasElement,
          options: CreateFluidSimulationOptions
        ) => {
          canvases.push(canvas);
          requested.push(options);
          await ready;
          const error = fail?.(options);
          if (error) {
            throw error;
          }
          const simulation = new FakeSimulation(
            options.backend === 'webgl2' ? 'webgl2' : 'webgpu',
            options
          );
          created.push(simulation);
          return simulation;
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(FluidSimComponent);
  await settle(fixture);
  return { fixture, created, canvases, requested };
}

async function settle(
  fixture: ComponentFixture<FluidSimComponent>
): Promise<void> {
  await fixture.whenStable();
  await Promise.resolve();
  await fixture.whenStable();
}

function byTestId(
  fixture: ComponentFixture<FluidSimComponent>,
  id: string
): HTMLElement {
  const element = fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  if (!element) {
    throw new Error(`no element ${id}`);
  }
  return element;
}

describe('FluidSimComponent', () => {
  it('creates the simulation on the canvas, starts it and names the backend', async () => {
    const { fixture, created, canvases } = await setUp();
    expect(created).toHaveLength(1);
    expect(canvases[0]).toBe(byTestId(fixture, 'fluid-canvas'));
    expect(created[0].options.backend).toBe('auto');
    expect(created[0].running).toBe(true);
    expect(created[0].splats).toBeGreaterThan(0);
    expect(byTestId(fixture, 'backend-badge').textContent).toContain('WebGPU');
  });

  it('hands a slider change to the running simulation', async () => {
    const { fixture, created } = await setUp();
    const slider = byTestId(fixture, 'vorticity') as HTMLInputElement;
    slider.value = '12';
    slider.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(created[0].updates.at(-1)).toMatchObject({ vorticity: 12 });
  });

  it('hands a preset to the running simulation', async () => {
    const { fixture, created } = await setUp();
    const neon = [
      ...byTestId(fixture, 'presets').querySelectorAll('mat-chip-option'),
    ].find((chip) => chip.textContent?.includes('Neon')) as HTMLElement;
    neon.querySelector('button')?.click();
    await settle(fixture);
    expect(created[0].updates.at(-1)).toMatchObject({ colorMode: 'rainbow' });
  });

  it('keeps the chosen preset marked when it is clicked again', async () => {
    const { fixture } = await setUp();
    const neon = () =>
      [
        ...byTestId(fixture, 'presets').querySelectorAll('mat-chip-option'),
      ].find((chip) => chip.textContent?.includes('Neon')) as HTMLElement;
    neon().querySelector('button')?.click();
    await settle(fixture);
    neon().querySelector('button')?.click();
    await settle(fixture);
    expect(
      neon().querySelector('[aria-selected]')?.getAttribute('aria-selected')
    ).toBe('true');
  });

  it('pauses and plays', async () => {
    const { fixture, created } = await setUp();
    byTestId(fixture, 'pause').click();
    await settle(fixture);
    expect(created[0].running).toBe(false);
    byTestId(fixture, 'pause').click();
    await settle(fixture);
    expect(created[0].running).toBe(true);
  });

  it('recreates the simulation on a new canvas when the backend changes', async () => {
    const { fixture, created, canvases } = await setUp();
    const webgl2 = [
      ...byTestId(fixture, 'backend').querySelectorAll('button'),
    ].find((button) => button.textContent?.includes('WebGL2'));
    webgl2?.click();
    await settle(fixture);
    expect(created).toHaveLength(2);
    expect(created[0].destroyed).toBe(true);
    expect(created[1].options.backend).toBe('webgl2');
    expect(canvases[1]).not.toBe(canvases[0]);
    expect(byTestId(fixture, 'backend-badge').textContent).toContain('WebGL2');
  });

  it('applies a setting changed while the simulation is still starting', async () => {
    let gpuReady: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => (gpuReady = resolve));
    const { fixture, created } = await setUp(undefined, ready);
    const slider = byTestId(fixture, 'vorticity') as HTMLInputElement;
    slider.value = '12';
    slider.dispatchEvent(new Event('input'));
    await settle(fixture);

    gpuReady();
    await settle(fixture);

    expect(created[0].updates.at(-1)).toMatchObject({ vorticity: 12 });
  });

  it('shows why nothing runs and keeps the controls, without a restart that cannot help', async () => {
    const { fixture } = await setUp(
      () => new FluidUnsupportedError([new Error('no gpu')])
    );
    expect(byTestId(fixture, 'problem').textContent).toContain(
      'neither WebGPU nor WebGL2'
    );
    expect(byTestId(fixture, 'problem').querySelector('button')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('feat-lazy-fluid-sim-controls')
    ).not.toBeNull();
  });

  it('restarts after the GPU stopped the simulation', async () => {
    const { fixture, created } = await setUp();
    created[0].options.onError?.(new Error('device lost'));
    await settle(fixture);
    (
      byTestId(fixture, 'problem').querySelector('button') as HTMLElement
    ).click();
    await settle(fixture);
    expect(created).toHaveLength(2);
    expect(created[0].destroyed).toBe(true);
    expect(
      fixture.nativeElement.querySelector('[data-testid="problem"]')
    ).toBeNull();
  });

  it('shows a GPU failure while running', async () => {
    const { fixture, created } = await setUp();
    created[0].options.onError?.(new Error('device lost'));
    await settle(fixture);
    expect(byTestId(fixture, 'problem').textContent).toContain('device lost');
  });

  it('keeps showing a GPU lost while the simulation started', async () => {
    const { fixture } = await setUp((options) => {
      options.onError?.(new Error('device lost while starting'));
      return undefined;
    });
    expect(byTestId(fixture, 'problem').textContent).toContain(
      'device lost while starting'
    );
  });

  it('ignores a failure of an attempt the visitor already left', async () => {
    let gpuReady: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => (gpuReady = resolve));
    const { fixture, requested } = await setUp(undefined, ready);
    const webgl2 = [
      ...byTestId(fixture, 'backend').querySelectorAll('button'),
    ].find((button) => button.textContent?.includes('WebGL2'));
    webgl2?.click();
    await settle(fixture);

    requested[0].onError?.(new Error('old device lost'));
    gpuReady();
    await settle(fixture);

    expect(
      fixture.nativeElement.querySelector('[data-testid="problem"]')
    ).toBeNull();
    expect(byTestId(fixture, 'backend-badge').textContent).toContain('WebGL2');
  });

  it('offers a restart when the GPU was lost while starting', async () => {
    let failures = 1;
    const { fixture, created } = await setUp(() =>
      failures-- > 0 ? new Error('device lost while starting') : undefined
    );
    expect(byTestId(fixture, 'problem').textContent).toContain(
      'device lost while starting'
    );
    (
      byTestId(fixture, 'problem').querySelector('button') as HTMLElement
    ).click();
    await settle(fixture);
    expect(created).toHaveLength(1);
    expect(
      fixture.nativeElement.querySelector('[data-testid="problem"]')
    ).toBeNull();
  });

  it('shows the frame rate', async () => {
    const { fixture, created } = await setUp();
    created[0].options.onStats?.({ framesPerSecond: 59.6 });
    await settle(fixture);
    expect(byTestId(fixture, 'fps').textContent).toContain('60 fps');
  });

  it('shows no frame rate while paused', async () => {
    const { fixture, created } = await setUp();
    created[0].options.onStats?.({ framesPerSecond: 60 });
    byTestId(fixture, 'pause').click();
    await settle(fixture);
    expect(byTestId(fixture, 'fps').textContent?.trim()).toBe('0 fps');
  });

  describe('copying the settings', () => {
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    afterEach(() => {
      if (clipboard) {
        Object.defineProperty(navigator, 'clipboard', clipboard);
      } else {
        delete (navigator as { clipboard?: unknown }).clipboard;
      }
    });

    function useClipboard(writeText?: (text: string) => Promise<void>): void {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: writeText ? { writeText } : undefined,
      });
    }

    it('copies the settings as JSON and says so', async () => {
      const written: string[] = [];
      useClipboard(async (text) => void written.push(text));
      const { fixture } = await setUp();
      byTestId(fixture, 'copy-settings').click();
      await settle(fixture);
      expect(JSON.parse(written[0])).toMatchObject({ vorticity: 30 });
      expect(byTestId(fixture, 'copy-settings').textContent).toContain(
        'Copied'
      );
    });

    it('does not claim a copy the browser refused', async () => {
      useClipboard(() => Promise.reject(new Error('denied')));
      const { fixture } = await setUp();
      byTestId(fixture, 'copy-settings').click();
      await settle(fixture);
      expect(byTestId(fixture, 'copy-settings').textContent).not.toContain(
        'Copied'
      );
    });

    it('does not claim a copy without a clipboard', async () => {
      useClipboard();
      const { fixture } = await setUp();
      byTestId(fixture, 'copy-settings').click();
      await settle(fixture);
      expect(byTestId(fixture, 'copy-settings').textContent).not.toContain(
        'Copied'
      );
    });
  });

  it('destroys the simulation with the page', async () => {
    const { fixture, created } = await setUp();
    fixture.destroy();
    expect(created[0].destroyed).toBe(true);
  });
});
