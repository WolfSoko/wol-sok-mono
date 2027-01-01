import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  CreateBvhLabOptions,
  LabSettings,
  LabState,
  OrbitCamera,
  SideState,
  Variant,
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

const SBVH: Variant = { builder: 'sbvh', width: 2, leafLimit: 4 };
const BINNED: Variant = { builder: 'binned', width: 2, leafLimit: 4 };

/** a side as it is once traced, with an image of its own */
const traced = (variant: Variant, averageSteps = 36): SideState => ({
  variant,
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
    averageSteps,
    highestSteps: 200,
    averageTests: 14,
    highestTests: 90,
    rays: 1000,
  },
  raysPerSecond: 5e6,
});

const ready = (a: SideState, b: SideState | null = null): LabState => ({
  status: 'ready',
  renderer: 'webgpu',
  fallback: null,
  problem: null,
  compareProblem: null,
  sides: { a, b },
});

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
  lab.options.onState({ ...ready(traced(SBVH)), ...change });
  await fixture.whenStable();
};

describe('BvhLabComponent', () => {
  it('passes the chosen builder, layer and renderer on', async () => {
    const { fixture, lab } = await setUp();
    await press(fixture, 'builder-hploc');
    await press(fixture, 'width-4');
    await press(fixture, 'layer-steps');
    await press(fixture, 'renderer-cpu');
    await press(fixture, 'harp');
    expect(lab.last).toMatchObject({
      variants: { a: { builder: 'hploc', width: 4, leafLimit: 4 } },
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
      variants: { a: { builder: 'binned' } },
      layer: 'final',
    });
    await press(fixture, 'reset');
    expect(JSON.parse(storage.getItem(BVH_SETTINGS_KEY) ?? '')).toMatchObject({
      variants: { a: { builder: 'sbvh' } },
    });
  });

  it('collects the numbers of each variant until the view changes', async () => {
    const { fixture, lab } = await setUp();
    await report(fixture, lab);
    await report(fixture, lab, { sides: { a: traced(BINNED, 359), b: null } });
    await report(fixture, lab, {
      sides: { a: traced({ ...BINNED, width: 8 }, 120), b: null },
    });
    expect(byId(fixture, 'numbers-sbvh-2-4')?.textContent).toContain('36.0');
    expect(byId(fixture, 'numbers-binned-2-4')?.textContent).toContain('359.0');
    // 120 steps through 8 boxes each
    expect(byId(fixture, 'numbers-binned-8-3')?.textContent).toContain('960');

    await press(fixture, 'view-above');
    await report(fixture, lab);
    expect(byId(fixture, 'numbers-sbvh-2-4')).not.toBeNull();
    expect(byId(fixture, 'numbers-binned-2-4')).toBeNull();
  });

  it('books numbers under the variant they belong to', async () => {
    const { fixture, lab } = await setUp();
    await press(fixture, 'builder-binned');
    await report(fixture, lab);
    expect(byId(fixture, 'numbers-sbvh-2-4')).not.toBeNull();
    expect(byId(fixture, 'numbers-binned-2-4')).toBeNull();
  });

  it('turns the leaf limit off for 8 boxes and says why', async () => {
    const { fixture } = await setUp();
    await press(fixture, 'width-8');
    expect(
      byId(fixture, 'leaf-16')?.querySelector('button')?.disabled ||
        byId(fixture, 'leaf-16')
          ?.querySelector('button')
          ?.getAttribute('aria-disabled') === 'true'
    ).toBe(true);
    expect(byId(fixture, 'leaf-explanation')?.textContent).toContain(
      'at most 3'
    );
  });

  describe('comparing', () => {
    const compared = async () => {
      const page = await setUp();
      await press(page.fixture, 'compare');
      return page;
    };

    it('names both variants with their steps', async () => {
      const { fixture, lab } = await compared();
      await report(fixture, lab, {
        sides: { a: traced(SBVH), b: traced(BINNED, 359) },
      });
      expect(byId(fixture, 'label-a')?.textContent).toContain('36 steps');
      expect(byId(fixture, 'label-b')?.textContent).toContain('359 steps');
      expect(byId(fixture, 'numbers-sbvh-2-4')).not.toBeNull();
      expect(byId(fixture, 'numbers-binned-2-4')).not.toBeNull();
    });

    it('shows no steps of the variant chosen before', async () => {
      const { fixture, lab } = await compared();
      await report(fixture, lab, {
        sides: { a: traced(SBVH), b: traced(BINNED, 359) },
      });
      await press(fixture, 'builder-hploc');
      expect(byId(fixture, 'label-a')?.textContent).toContain('H-PLOC');
      expect(byId(fixture, 'label-a')?.textContent).not.toContain('steps');
      expect(byId(fixture, 'label-b')?.textContent).toContain('359 steps');
    });

    it('changes only the chosen side', async () => {
      const { fixture, lab } = await compared();
      await press(fixture, 'side-b');
      await press(fixture, 'builder-hploc');
      expect(lab.last.variants).toMatchObject({
        a: { builder: 'sbvh' },
        b: { builder: 'hploc' },
      });
    });

    it('moves the divider with the arrow keys, not the camera', async () => {
      const { fixture, lab } = await compared();
      const moves = lab.cameras.length;
      const divider = byId(fixture, 'divider');
      divider?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
      );
      await fixture.whenStable();
      expect(lab.last.divider).toBeCloseTo(0.52);
      expect(divider?.getAttribute('aria-valuenow')).toBe('52');
      expect(lab.cameras).toHaveLength(moves);
    });

    it.each([
      ['ArrowUp', 0.52],
      ['ArrowDown', 0.48],
      ['Home', 0],
      ['End', 1],
    ])('moves the divider with %s', async (key, place) => {
      const { fixture, lab } = await compared();
      byId(fixture, 'divider')?.dispatchEvent(
        new KeyboardEvent('keydown', { key })
      );
      await fixture.whenStable();
      expect(lab.last.divider).toBeCloseTo(place);
    });

    it('drags the divider without turning the camera', async () => {
      const { fixture, lab } = await compared();
      const moves = lab.cameras.length;
      const stage = byId(fixture, 'stage') as HTMLElement;
      stage.getBoundingClientRect = () =>
        ({ left: 100, top: 0, width: 400, height: 200 }) as DOMRect;
      const divider = byId(fixture, 'divider');
      const fire = (type: string, clientX: number) =>
        divider?.dispatchEvent(
          Object.assign(new MouseEvent(type, { clientX, bubbles: true }), {
            pointerId: 1,
          })
        );
      fire('pointerdown', 300);
      fire('pointermove', 200);
      fire('pointerup', 200);
      fire('pointermove', 400);
      await fixture.whenStable();
      expect(lab.last.divider).toBeCloseTo(0.25);
      expect(lab.cameras).toHaveLength(moves);
    });

    it('goes back to one variant when two do not fit, and says so', async () => {
      const { fixture, lab } = await compared();
      await report(fixture, lab, { compareProblem: 'No memory left.' });
      expect(lab.last.compare).toBe(false);
      expect(byId(fixture, 'divider')).toBeNull();
      expect(byId(fixture, 'compare-problem')?.textContent).toContain(
        'No memory left.'
      );
    });
  });

  it('takes the controls into fullscreen, in a drawer to open and close', async () => {
    Object.defineProperty(document, 'fullscreenEnabled', {
      configurable: true,
      value: true,
    });
    const { fixture, lab } = await setUp();
    document.body.append(fixture.nativeElement);
    const bench = byId(fixture, 'bench') as HTMLElement;
    const request = jest.fn();
    bench.requestFullscreen = request;
    const enter = async (element: Element | null) => {
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        value: element,
      });
      document.dispatchEvent(new Event('fullscreenchange'));
      await fixture.whenStable();
    };
    expect(byId(fixture, 'toggle-controls')).toBeNull();

    bench
      .querySelector<HTMLElement>('button[aria-label="Fullscreen"]')
      ?.click();
    // what goes fullscreen holds the controls, or they would be gone
    expect(request).toHaveBeenCalledTimes(1);
    expect(bench.contains(byId(fixture, 'builder-sbvh'))).toBe(true);
    expect(bench.contains(byId(fixture, 'width-4'))).toBe(true);
    expect(bench.contains(byId(fixture, 'layer-steps'))).toBe(true);

    await enter(bench);
    // jsdom has no layout, so this is the narrow case: closed at first
    expect(bench.classList).not.toContain('open');
    await press(fixture, 'toggle-controls');
    expect(bench.classList).toContain('open');
    await press(fixture, 'toggle-controls');
    expect(bench.classList).not.toContain('open');
    // a closed drawer hides its messages, so the picture shows this one
    await report(fixture, lab, { compareProblem: 'No memory left.' });
    expect(byId(fixture, 'compare-note')?.textContent).toContain('No memory');

    byId(fixture, 'toggle-controls')?.focus();
    await enter(null);
    expect(byId(fixture, 'toggle-controls')).toBeNull();
    expect(document.activeElement).toBe(byId(fixture, 'stage'));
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

  it('reads the pixel again when a new picture is there', async () => {
    const { fixture, lab } = await setUp();
    byId(fixture, 'stage')?.dispatchEvent(new MouseEvent('pointermove'));
    await press(fixture, 'view-above');
    expect(byId(fixture, 'pixel')).toBeNull();
    await report(fixture, lab);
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
