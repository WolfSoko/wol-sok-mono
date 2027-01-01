import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  Box,
  CreateBvhLabOptions,
  LabSettings,
  LabState,
  OrbitCamera,
  RayState,
  SideState,
  Variant,
  WalkStep,
} from '@wolsok/feat-shared-bvh-lab';
import { KeyValueStorage } from '@wolsok/utils-browser-storage';
import { BVH_LAB_FACTORY, BvhLabHandle } from './bvh-lab-factory';
import { BvhLabComponent } from './bvh-lab.component';
import {
  BVH_SETTINGS_KEY,
  BVH_SETTINGS_STORAGE,
  LOW_POWER_DEVICE,
} from './bvh-settings.store';
import { REDUCED_MOTION } from './ray-player';

/** where the camera stands beside every ray here */
const BESIDE: OrbitCamera = {
  target: [1, 2, 3],
  yaw: 1,
  pitch: 0.3,
  distance: 4,
};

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
    shadowSteps: 12,
  });
  public depthOf = () => null;
  public readonly picked: [number, number][] = [];
  public readonly looks: (Box | null)[] = [];
  public readonly followRay = (x: number, y: number) =>
    void this.picked.push([x, y]);
  public readonly stopRay = () =>
    this.options.onState({ ...ready(traced(SBVH)), ray: null });
  public async lookAtRay(box: Box | null): Promise<OrbitCamera | null> {
    this.looks.push(box);
    return BESIDE;
  }
  /** where the camera has to go after a turn by hand */
  public wayOut: OrbitCamera | null = null;
  public readonly leaveTheWall = async () => this.wayOut;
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
    averageAllSteps: averageSteps + 20,
    raysPerPixel: 1.9,
  },
  raysPerSecond: 5e6,
  passes: 0,
  light: null,
});

const ready = (a: SideState, b: SideState | null = null): LabState => ({
  status: 'ready',
  renderer: 'webgpu',
  fallback: null,
  problem: null,
  light: 'simple',
  lightProblem: null,
  compareProblem: null,
  sides: { a, b },
  boxes: { a: null, b: null },
  ray: null,
});

const box = (size: number): Box => ({
  low: [0, 0, 0],
  high: [size, size, size],
});

/** a walk of so many steps, whose boxes get smaller */
const walkOf = (count: number): WalkStep[] =>
  Array.from({ length: count }, (_, index) => ({
    node: box(count - index),
    hit: [],
    missed: [],
    waiting: [],
    triangles: [],
    nearest: index === count - 1 ? 5 : null,
  }));

const rayOf = (a: number, b: number | null = null): RayState => ({
  pick: { camera: new Float32Array(15), width: 9, height: 9, x: 1, y: 1 },
  ray: { origin: [0, 0, 0], direction: [0, 0, -1], length: 5, hits: true },
  walks: { a: walkOf(a), b: b === null ? null : walkOf(b) },
  complete: true,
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
      // the camera is at its goal at once; flying has a spec of its own
      { provide: REDUCED_MOTION, useValue: true },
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
    await press(fixture, 'layer-allSteps');
    expect(byId(fixture, 'legend')?.textContent).toContain('400 or more');
    await press(fixture, 'layer-depth');
    expect(byId(fixture, 'legend')).toBeNull();
  });

  describe('the light', () => {
    const lit = (passes: number, stepsPerPixel: number): SideState => ({
      ...traced(SBVH),
      passes,
      light: { raysPerPixel: 2.4, stepsPerPixel, raysPerSecond: 7e6 },
    });
    const numbers = (fixture: ComponentFixture<unknown>) =>
      byId(fixture, 'numbers-sbvh-2-4')?.textContent;

    it('has its controls with the full light only', async () => {
      const { fixture, lab } = await setUp();
      await report(fixture, lab);
      expect(byId(fixture, 'bounces')).toBeNull();
      await press(fixture, 'light-full');
      expect(lab.last.light).toBe('full');
      await report(fixture, lab, { light: 'full' });
      await press(fixture, 'sun');
      await press(fixture, 'lamps');
      const bounces = byId(fixture, 'bounces') as HTMLInputElement;
      bounces.value = '7';
      bounces.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(lab.last).toMatchObject({ sun: false, lamps: false, bounces: 7 });
    });

    it('counts the passes of the side that is behind', async () => {
      const { fixture, lab } = await setUp();
      const sides = { a: lit(5, 90), b: lit(4, 90) };
      await report(fixture, lab, { light: 'full', sides });
      expect(byId(fixture, 'pass-count')?.textContent).toBe('Pass 5 of 64');
      await press(fixture, 'compare');
      await report(fixture, lab, { light: 'full', sides });
      expect(byId(fixture, 'pass-count')?.textContent).toBe('Pass 4 of 64');
      await report(fixture, lab, { light: 'simple', sides });
      expect(byId(fixture, 'pass-count')).toBeNull();
    });

    it('puts the cost of all rays into the table, for each light anew', async () => {
      const { fixture, lab } = await setUp();
      const side = lit(1, 91);
      // the numbers of the simple light do not stand under the full one
      const unlit = { ...side, light: null, passes: 0 };
      await report(fixture, lab, {
        light: 'full',
        sides: { a: unlit, b: null },
      });
      expect(numbers(fixture)).toBeUndefined();
      await report(fixture, lab, {
        light: 'full',
        sides: { a: side, b: null },
      });
      expect(numbers(fixture)).toContain('91');
      expect(numbers(fixture)).toContain('7.0 M');
      // the same picture in the other light is another row
      await report(fixture, lab, { sides: { a: side, b: null } });
      expect(numbers(fixture)).toContain('56');
      expect(numbers(fixture)).toContain('5.0 M');
    });

    it('can be asked for again after it found no memory', async () => {
      const { fixture, lab } = await setUp();
      await press(fixture, 'light-full');
      await report(fixture, lab, { light: 'full' });
      await report(fixture, lab, { lightProblem: 'there is no memory' });
      expect(lab.last.light).toBe('simple');
      await press(fixture, 'light-full');
      expect(lab.last.light).toBe('full');
    });

    it('says why the simple light is on', async () => {
      const { fixture, lab } = await setUp();
      await report(fixture, lab, { lightProblem: 'it is too slow here' });
      expect(byId(fixture, 'light-problem')?.textContent).toContain(
        'because it is too slow here'
      );
    });
  });

  it('shows the bounding boxes on demand, with their number and level', async () => {
    const { fixture, lab } = await setUp();
    expect(byId(fixture, 'level')).toBeNull();
    expect(byId(fixture, 'box-overlay')?.hidden).toBe(true);
    await press(fixture, 'show-boxes');
    expect(lab.last.boxes).toBe(true);
    expect(byId(fixture, 'box-overlay')?.hidden).toBe(false);

    const words = new Uint32Array(7);
    await report(fixture, lab, {
      boxes: { a: { level: 8, count: 1, words }, b: null },
    });
    expect(byId(fixture, 'box-count')?.textContent).toContain('1 box');
    // the tree is 4 levels deep, and so is the slider
    expect(byId(fixture, 'level')?.getAttribute('max')).toBe('4');
  });

  it('keeps level and slider together while a tree is built', async () => {
    const { fixture, lab } = await setUp();
    await press(fixture, 'show-boxes');
    const side = (depth: number): SideState => {
      const state = traced(SBVH);
      return { ...state, tree: state.tree && { ...state.tree, depth } };
    };
    const thumb = () => byId(fixture, 'level') as HTMLInputElement;
    const shown = () =>
      byId(fixture, 'level')?.closest('feat-lazy-bvh-lab-slider')?.textContent;

    await report(fixture, lab, { sides: { a: side(5), b: null } });
    expect([thumb().max, thumb().value]).toEqual(['5', '5']);
    expect(shown()).toContain('5');
    // no tree: the slider stays as it is
    await report(fixture, lab, { sides: { a: null, b: null } });
    expect(thumb().max).toBe('5');
    // the level of the settings is back where the tree is deep enough
    await report(fixture, lab, { sides: { a: side(23), b: null } });
    expect([thumb().max, thumb().value]).toEqual(['23', '8']);
    expect(shown()).toContain('8');
  });

  it('counts only the boxes of the sides and the level on show', async () => {
    const { fixture, lab } = await setUp();
    await press(fixture, 'show-boxes');
    const boxes = (level: number) => ({
      level,
      count: 32,
      words: new Uint32Array(7),
    });
    const count = () => byId(fixture, 'box-count')?.textContent?.trim();
    await report(fixture, lab, { boxes: { a: boxes(8), b: boxes(8) } });
    expect(count()).toMatch(/^32\s+boxes$/);
    await report(fixture, lab, { boxes: { a: boxes(3), b: null } });
    expect(count()).toBe('');
  });

  it('says when there are too many boxes to draw', async () => {
    const { fixture, lab } = await setUp();
    await press(fixture, 'show-boxes');
    await report(fixture, lab, {
      boxes: {
        a: { level: 8, count: 47573, words: new Uint32Array() },
        b: null,
      },
    });
    const text = byId(fixture, 'box-count')?.textContent;
    expect(text).toContain('47,573 boxes');
    expect(text).toContain('choose a lower level');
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

  describe('following a ray', () => {
    const following = async (ray: RayState = rayOf(3)) => {
      const page = await setUp();
      await press(page.fixture, 'follow-middle');
      await report(page.fixture, page.lab, { ray });
      await page.fixture.whenStable();
      return page;
    };
    const text = (fixture: ComponentFixture<unknown>, side: 'a' | 'b') =>
      byId(fixture, `ray-text-${side}`)?.textContent ?? '';
    const camera = (lab: FakeLab) => lab.cameras[lab.cameras.length - 1];

    it('starts with a click on a pixel, and for the keyboard in the middle', async () => {
      const { fixture, lab } = await setUp();
      const stage = byId(fixture, 'stage') as HTMLElement;
      stage.getBoundingClientRect = () =>
        ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
      for (const type of ['pointerdown', 'pointerup']) {
        stage.dispatchEvent(
          Object.assign(new MouseEvent(type, { clientX: 50, clientY: 75 }), {
            pointerId: 1,
          })
        );
      }
      await press(fixture, 'follow-middle');
      expect(lab.picked).toEqual([
        [0.25, 0.75],
        [0.5, 0.5],
      ]);
      expect(byId(fixture, 'ray-bar')).toBeNull();
    });

    it('goes through the steps with the buttons, and to the end', async () => {
      const { fixture } = await following();
      expect(text(fixture, 'a')).toContain('Step 1 of 3');
      await press(fixture, 'ray-next');
      expect(text(fixture, 'a')).toContain('Step 2 of 3');
      await press(fixture, 'ray-back');
      await press(fixture, 'ray-back');
      expect(text(fixture, 'a')).toContain('Step 1 of 3');
      await press(fixture, 'ray-end');
      expect(text(fixture, 'a')).toContain('Done after 3 steps');
      await press(fixture, 'ray-start');
      expect(text(fixture, 'a')).toContain('Step 1 of 3');
    });

    it('is a race with two variants: the shorter walk is done first', async () => {
      const { fixture } = await following(rayOf(2, 4));
      await press(fixture, 'ray-next');
      await press(fixture, 'ray-next');
      expect(text(fixture, 'a')).toContain('Done after 2 steps');
      expect(text(fixture, 'b')).toContain('Step 3 of 4');
    });

    it('looks at the ray from the side, and comes back when it closes', async () => {
      const { fixture, lab } = await setUp();
      await press(fixture, 'view-above');
      const before = camera(lab);
      await press(fixture, 'follow-middle');
      await report(fixture, lab, { ray: rayOf(3) });
      expect(camera(lab)).toEqual(BESIDE);

      await press(fixture, 'ray-close');
      expect(camera(lab)).toEqual(before);
      expect(byId(fixture, 'ray-bar')).toBeNull();
      expect(document.activeElement === byId(fixture, 'stage')).toBe(
        fixture.nativeElement.isConnected
      );
    });

    it('comes back to the first view after several rays', async () => {
      const { fixture, lab } = await setUp();
      await press(fixture, 'view-above');
      const before = camera(lab);
      for (let pick = 0; pick < 3; pick++) {
        await press(fixture, 'follow-middle');
        await report(fixture, lab, { ray: rayOf(3) });
      }
      expect(camera(lab)).toEqual(BESIDE);
      await press(fixture, 'ray-close');
      expect(camera(lab)).toEqual(before);
    });

    it('leaves the wall a turn by hand ended in', async () => {
      const { fixture, lab } = await following();
      lab.wayOut = { ...BESIDE, distance: 1.5 };
      byId(fixture, 'stage')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft' })
      );
      await new Promise((resolve) => setTimeout(resolve, 250));
      await fixture.whenStable();
      expect(camera(lab)).toEqual(lab.wayOut);
    });

    it('stays at a view that was chosen while a ray is followed', async () => {
      const { fixture, lab } = await following();
      lab.wayOut = BESIDE;
      await press(fixture, 'view-above');
      const chosen = camera(lab);
      await new Promise((resolve) => setTimeout(resolve, 250));
      await fixture.whenStable();
      expect(camera(lab)).toBe(chosen);
      expect(chosen).not.toEqual(BESIDE);
    });

    it('lets a move by hand win over a look that waits', async () => {
      const { fixture, lab } = await following();
      await press(fixture, 'ray-close-up');
      const answers: (() => void)[] = [];
      jest
        .spyOn(lab, 'lookAtRay')
        .mockImplementation(
          () => new Promise((resolve) => answers.push(() => resolve(BESIDE)))
        );
      await press(fixture, 'ray-next');
      // asked for while the last answer is still out
      await press(fixture, 'ray-next');
      byId(fixture, 'stage')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft' })
      );
      await fixture.whenStable();
      const turned = camera(lab);
      answers.forEach((answer) => answer());
      await fixture.whenStable();
      expect(answers).toHaveLength(1);
      expect(camera(lab)).toBe(turned);
    });

    it('keeps its step and the slider when another tree is recorded', async () => {
      const first = rayOf(27);
      const { fixture, lab } = await following(first);
      for (let step = 0; step < 15; step++) {
        await press(fixture, 'ray-next');
      }
      await report(fixture, lab, {
        ray: { ...first, walks: { a: null, b: null }, complete: false },
      });
      await report(fixture, lab, {
        ray: { ...first, walks: rayOf(260).walks },
      });
      expect(text(fixture, 'a')).toContain('Step 16 of 260');
      const slider = byId(fixture, 'ray-slider') as HTMLInputElement;
      expect(slider.value).toBe('16');
      expect(slider.max).toBe('261');
      expect(slider.getAttribute('aria-valuetext')).toBe('Step 16');
      await press(fixture, 'ray-end');
      expect(slider.getAttribute('aria-valuetext')).toBe('End');
    });

    it('closes a drawer that would hide the steps', async () => {
      const { fixture, lab } = await setUp();
      const bench = byId(fixture, 'bench') as HTMLElement;
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        value: bench,
      });
      document.dispatchEvent(new Event('fullscreenchange'));
      await fixture.whenStable();
      await press(fixture, 'toggle-controls');
      expect(bench.classList).toContain('open');
      await report(fixture, lab, { ray: rayOf(3) });
      expect(bench.classList).not.toContain('open');
    });

    it('stays still when less motion is wanted, until asked to come close', async () => {
      const { fixture, lab } = await following();
      expect(lab.looks).toEqual([null]);
      await press(fixture, 'ray-next');
      expect(lab.looks).toEqual([null]);

      await press(fixture, 'ray-close-up');
      await press(fixture, 'ray-next');
      // the third box of the walk is the smallest
      expect(lab.looks[lab.looks.length - 1]).toEqual(box(1));
    });

    it('leaves the camera alone once it is moved by hand', async () => {
      const { fixture, lab } = await following();
      await press(fixture, 'ray-close-up');
      byId(fixture, 'stage')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft' })
      );
      await fixture.whenStable();
      const looks = lab.looks.length;
      await press(fixture, 'ray-next');
      expect(lab.looks).toHaveLength(looks);
    });

    it('keeps the numbers of the view it came from', async () => {
      const { fixture, lab } = await setUp();
      await report(fixture, lab);
      await press(fixture, 'follow-middle');
      await report(fixture, lab, {
        ray: rayOf(3),
        sides: { a: traced(SBVH, 999), b: null },
      });
      await press(fixture, 'ray-close');
      const row = byId(fixture, 'numbers-sbvh-2-4')?.textContent;
      expect(row).toContain('36.0');
      expect(row).not.toContain('999');
    });

    it('stands inside what goes fullscreen', async () => {
      const { fixture } = await following();
      expect(byId(fixture, 'bench')?.contains(byId(fixture, 'ray-bar'))).toBe(
        true
      );
    });

    it('tells the kinds of lines apart without colour', async () => {
      const { fixture } = await following();
      const lines = [
        ...(byId(fixture, 'ray-bar')?.querySelectorAll('svg line') ?? []),
      ].map(
        (line) =>
          `${line.getAttribute('stroke-width')} ${line.getAttribute('stroke-dasharray')}`
      );
      const [, node, hit, missed, waiting] = lines;
      expect(new Set([node, hit, missed, waiting]).size).toBe(4);
    });
  });
});
