import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  CreateBvhLabOptions,
  LabSettings,
  LabState,
  OrbitCamera,
} from '@wolsok/feat-shared-bvh-lab';
import { KeyValueStorage } from '@wolsok/utils-browser-storage';
import { BVH_LAB_FACTORY, BvhLabHandle } from './bvh-lab-factory';
import { BvhLabComponent } from './bvh-lab.component';
import {
  BVH_SETTINGS_KEY,
  BVH_SETTINGS_STORAGE,
  LOW_POWER_DEVICE,
} from './bvh-settings.store';

class FakeLab implements BvhLabHandle {
  public readonly settings: LabSettings[] = [];
  public readonly cameras: OrbitCamera[] = [];
  public restarts = 0;
  public destroyed = false;

  public constructor(public readonly options: CreateBvhLabOptions) {}

  public updateSettings = (settings: LabSettings) =>
    void this.settings.push(settings);
  public moveCamera = (camera: OrbitCamera) => void this.cameras.push(camera);
  public resize = () => undefined;
  public inspect = () => ({
    distance: 4,
    slot: 0,
    steps: 31,
    tests: 7,
    lit: true,
  });
  public restart = () => void this.restarts++;
  public destroy = () => void (this.destroyed = true);

  public get last(): LabSettings {
    return this.settings[this.settings.length - 1];
  }
}

const READY: LabState = {
  status: 'ready',
  renderer: 'webgpu',
  fallback: null,
  problem: null,
  tree: {
    triangles: 10,
    slots: 12,
    nodes: 9,
    depth: 4,
    sahCost: 65,
    buildMs: 120,
    bytes: 2e6,
  },
  frame: {
    averageSteps: 36,
    highestSteps: 200,
    averageTests: 14,
    highestTests: 90,
    rays: 1000,
  },
  raysPerSecond: 5e6,
};

function memoryStorage(stored?: object): KeyValueStorage {
  const entries = new Map<string, string>();
  if (stored) {
    entries.set(BVH_SETTINGS_KEY, JSON.stringify(stored));
  }
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => void entries.set(key, value),
    removeItem: (key) => void entries.delete(key),
  };
}

async function setUp(storage = memoryStorage()) {
  const labs: FakeLab[] = [];
  TestBed.configureTestingModule({
    imports: [BvhLabComponent],
    providers: [
      { provide: BVH_SETTINGS_STORAGE, useValue: storage },
      { provide: LOW_POWER_DEVICE, useValue: false },
      {
        provide: BVH_LAB_FACTORY,
        useValue: (options: CreateBvhLabOptions) => {
          labs.push(new FakeLab(options));
          return labs[labs.length - 1];
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(BvhLabComponent);
  await fixture.whenStable();
  return { fixture, lab: labs[0] };
}

const byId = (fixture: ComponentFixture<unknown>, id: string) =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
    `[data-testid="${id}"]`
  );
const press = async (fixture: ComponentFixture<unknown>, id: string) => {
  const element = byId(fixture, id);
  (element?.querySelector<HTMLElement>('input, button') ?? element)?.click();
  await fixture.whenStable();
};
const report = async (
  fixture: ComponentFixture<unknown>,
  lab: FakeLab,
  change: Partial<LabState> = {}
) => {
  // every traced image brings numbers of its own
  const frame = READY.frame && { ...READY.frame };
  lab.options.onState({ ...READY, frame, ...change });
  await fixture.whenStable();
};

describe('BvhLabComponent', () => {
  it('passes the chosen builder, layer and renderer on', async () => {
    const { fixture, lab } = await setUp();
    await press(fixture, 'builder-hploc');
    await press(fixture, 'layer-steps');
    await press(fixture, 'renderer-cpu');
    await press(fixture, 'harp');
    expect(lab.last).toMatchObject({
      builder: 'hploc',
      layer: 'steps',
      renderer: 'cpu',
      harp: false,
    });
    expect(byId(fixture, 'builder-explanation')?.textContent).toContain(
      'bottom up'
    );
  });

  it('shows the legend only for the heatmaps', async () => {
    const { fixture } = await setUp();
    expect(byId(fixture, 'legend')).toBeNull();
    await press(fixture, 'layer-steps');
    expect(byId(fixture, 'legend')?.textContent).toContain('160 or more');
    await press(fixture, 'layer-depth');
    expect(byId(fixture, 'legend')).toBeNull();
  });

  it('keeps the settings for the next visit, and resets them', async () => {
    const storage = memoryStorage({ builder: 'binned', layer: 'nonsense' });
    const { fixture, lab } = await setUp(storage);
    expect(lab.options.settings).toMatchObject({
      builder: 'binned',
      layer: 'final',
    });
    await press(fixture, 'reset');
    expect(JSON.parse(storage.getItem(BVH_SETTINGS_KEY) ?? '')).toMatchObject({
      builder: 'sbvh',
    });
  });

  it('collects the numbers of each builder until the view changes', async () => {
    const { fixture, lab } = await setUp();
    await report(fixture, lab);
    await press(fixture, 'builder-binned');
    await report(fixture, lab, {
      frame: {
        ...(READY.frame as never as object),
        averageSteps: 359,
      } as never,
    });
    expect(byId(fixture, 'numbers-sbvh')?.textContent).toContain('36.0');
    expect(byId(fixture, 'numbers-binned')?.textContent).toContain('359.0');

    await press(fixture, 'view-above');
    await report(fixture, lab);
    expect(byId(fixture, 'numbers-sbvh')).toBeNull();
    expect(byId(fixture, 'numbers-binned')).not.toBeNull();
  });

  it('does not book old numbers under a builder just chosen', async () => {
    const { fixture, lab } = await setUp();
    lab.options.onState(READY);
    await press(fixture, 'builder-binned');
    lab.options.onState({ ...READY, fallback: null });
    await fixture.whenStable();
    expect(byId(fixture, 'numbers-sbvh')).not.toBeNull();
    expect(byId(fixture, 'numbers-binned')).toBeNull();
  });

  it('says why the rays run on the CPU', async () => {
    const { fixture, lab } = await setUp();
    await report(fixture, lab, { renderer: 'cpu', fallback: 'No WebGPU.' });
    expect(byId(fixture, 'renderer-badge')?.textContent).toContain('CPU');
    expect(byId(fixture, 'fallback')?.textContent).toContain('No WebGPU.');
  });

  it('shows the numbers under the pointer', async () => {
    const { fixture } = await setUp();
    byId(fixture, 'stage')?.dispatchEvent(new MouseEvent('pointermove'));
    await fixture.whenStable();
    expect(byId(fixture, 'pixel')?.textContent).toContain('31 steps');
  });

  it('offers a new start after a failure', async () => {
    const { fixture, lab } = await setUp();
    await report(fixture, lab, { status: 'failed', problem: 'out of memory' });
    const problem = byId(fixture, 'problem');
    expect(problem?.textContent).toContain('out of memory');
    problem?.querySelector('button')?.click();
    expect(lab.restarts).toBe(1);
  });

  it('names TinyBVH and its licence, and stops when it closes', async () => {
    const { fixture, lab } = await setUp();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        'a[href="https://github.com/jbikker/tinybvh"]'
      )
    ).not.toBeNull();
    expect(byId(fixture, 'licenses')?.getAttribute('href')).toBe(
      'tinybvh/LICENSES.txt'
    );
    fixture.destroy();
    expect(lab.destroyed).toBe(true);
  });
});
