import { BvhLab, LabState } from './bvh-lab';
import { BuilderId, SideId, Variant, variantKey } from './builders';
import { CAMERA_VIEWS, orbit } from './camera';
import { HIT_WORDS, HitImage } from './hits';
import {
  FrameRequest,
  LightRequest,
  NoRoomError,
  RendererKind,
  SceneRenderer,
} from './renderer';
import { defaultSettings, LabSettings } from './settings';
import { WorkerClient, WorkerError } from './worker/worker-client';

class FakeRenderer implements SceneRenderer {
  public readonly pixelBudget = 400;
  public readonly calls: string[] = [];
  public readonly requests: FrameRequest[] = [];
  /** holds a trace back until it is called */
  public release: (() => void) | null = null;
  public slow = false;
  /** what every pixel of a side counts */
  public steps: Record<SideId, number> = { a: 0, b: 0 };
  /** what the next trace fails with, as a lost GPU does */
  public failure: Error | null = null;

  public constructor(public readonly kind: RendererKind) {}

  public setMesh = () => this.calls.push('mesh');
  /** the side whose next tree finds no room */
  public noRoomFor: SideId | null = null;

  public async setTree(side: SideId): Promise<void> {
    this.calls.push(`tree ${side}`);
    if (side === this.noRoomFor) {
      throw new NoRoomError('no memory left');
    }
  }
  public clearSide = (side: SideId) => this.calls.push(`clear ${side}`);
  public setLabels = async (side: SideId) =>
    void this.calls.push(`labels ${side}`);
  /** parts of a frame, what each takes, and what a drawing takes */
  public parts = 0;
  public partMs = 0;
  public drawMs = 0;

  public draw = (_look: unknown, divider: number | null) => {
    jest.advanceTimersByTime(this.drawMs);
    this.calls.push(divider === null ? 'draw' : `draw ${divider}`);
  };
  public destroy = () => this.calls.push('destroy');

  /** a pass of the full light takes so long */
  public lightMs = 0;
  public lightFailure: Error | null = null;
  public readonly lights: LightRequest[] = [];

  public async light(side: SideId, request: LightRequest) {
    const { first, readBack, width } = request;
    this.calls.push(
      `${width < 28 ? 'glimpse' : first ? 'first' : 'pass'} ${side}`
    );
    this.lights.push(request);
    jest.advanceTimersByTime(this.compileMs);
    if (request.cancelled()) {
      return null;
    }
    if (this.slowLight) {
      await new Promise<void>((resolve) => (this.release = resolve));
    }
    jest.advanceTimersByTime(this.lightMs);
    if (this.lightFailure) {
      throw this.lightFailure;
    }
    const stats = { raysPerPixel: 2, stepsPerPixel: 90, raysPerSecond: 5 };
    if (request.cancelled()) {
      return null;
    }
    if (readBack) {
      // the GPU's numbers come after the last question whether to stop
      this.readingBack?.();
    }
    return { stats: readBack ? stats : null };
  }
  public slowLight = false;
  public readingBack: (() => void) | null = null;
  /** before the first part of a pass */
  public compileMs = 0;

  private imageOf(side: SideId, { width, height }: FrameRequest): HitImage {
    const image = new HitImage(width, height);
    for (let word = 2; word < image.words.length; word += HIT_WORDS) {
      image.words[word] = this.steps[side];
    }
    return image;
  }

  public async trace(side: SideId, request: FrameRequest) {
    this.calls.push(`${request.readBack ? 'full' : 'preview'} ${side}`);
    this.requests.push(request);
    if (this.slow) {
      await new Promise<void>((resolve) => (this.release = resolve));
    }
    for (let part = 0; part < this.parts; part++) {
      jest.advanceTimersByTime(this.partMs);
      request.progress();
    }
    if (this.failure) {
      throw this.failure;
    }
    return request.cancelled()
      ? null
      : { image: this.imageOf(side, request), traceMs: 10 };
  }
}

/** the events of a walk that reads the root and misses both boxes */
const ONE_STEP = {
  events: new Uint32Array([
    0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 0, 0, 0, 0, 0, 0, 2, 2, 0, 0, 0, 0, 0, 0,
  ]),
  corners: new Float32Array(),
};

const settle = async () => {
  for (let turn = 0; turn < 50; turn++) {
    await Promise.resolve();
  }
};

function setUp(
  settings: Partial<LabSettings> = {},
  webgpu: 'works' | 'missing' = 'works'
) {
  const tasks: string[] = [];
  const run = (task: { kind: string; side?: SideId; variant?: Variant }) => {
    tasks.push(
      task.variant ? `${task.side} ${variantKey(task.variant)}` : task.kind
    );
    const words = new Uint32Array(16);
    return {
      cancel: () => undefined,
      result: Promise.resolve(
        {
          load: { triangleCount: 5, vertices: words, attributes: words },
          build: { nodes: words, slots: words, nodeCount: 1, buildMs: 3 },
          labels: words,
          boxes: { count: 2, words: new Uint32Array(14) },
          clear: null,
          record: ONE_STEP,
          look: CAMERA_VIEWS[2].camera,
          free: null,
        }[task.kind]
      ),
    };
  };
  const worker = { run, destroy: jest.fn() } as unknown as WorkerClient;
  const startWorker = jest.fn(() => worker);
  const states: LabState[] = [];
  const renderers: FakeRenderer[] = [];
  const lost: ((error: Error) => void)[] = [];
  const start = (kind: RendererKind) => async (onLost: (e: Error) => void) => {
    if (kind === 'webgpu' && webgpu === 'missing') {
      throw new Error('This browser offers no WebGPU.');
    }
    lost.push(onLost);
    renderers.push(new FakeRenderer(kind));
    return renderers[renderers.length - 1];
  };
  const first: LabSettings = {
    ...defaultSettings(),
    light: 'simple',
    ...settings,
  };
  const lab = new BvhLab({
    startWorker,
    renderers: { webgpu: start('webgpu'), cpu: start('cpu') },
    settings: first,
    camera: CAMERA_VIEWS[0].camera,
    onState: (state) => states.push(state),
  });
  return {
    lab,
    worker,
    startWorker,
    tasks,
    states,
    renderers,
    lost,
    settings: first,
    state: () => states[states.length - 1],
  };
}

const withBuilder = (
  settings: LabSettings,
  side: SideId,
  builder: BuilderId
): LabSettings => ({
  ...settings,
  variants: {
    ...settings.variants,
    [side]: { ...settings.variants[side], builder },
  },
});

describe('BvhLab', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('waits for a stage, then loads, builds and traces', async () => {
    const { lab, tasks, renderers, state } = setUp();
    lab.updateSettings({ ...defaultSettings(), light: 'simple' });
    await settle();
    expect(tasks).toEqual([]);

    lab.resize({ width: 40, height: 20 });
    await settle();

    expect(tasks).toEqual(['load', 'a sbvh-2-4']);
    expect(renderers[0].calls).toEqual([
      'mesh',
      'tree a',
      'preview a',
      'draw',
      'full a',
      'draw',
    ]);
    expect(state()).toMatchObject({ status: 'ready', renderer: 'webgpu' });
    expect(state().sides.a?.raysPerSecond).toBeGreaterThan(0);
    expect(lab.inspect(0.5, 0.5)).not.toBeNull();
    expect(lab.inspect(1.2, 0.5)).toBeNull();
  });

  it('draws a frame in the making now and then, not after every part', async () => {
    const { lab, renderers } = setUp();
    lab.resize({ width: 40, height: 20 });
    await settle();
    const [renderer] = renderers;
    renderer.calls.length = 0;
    renderer.parts = 50;
    renderer.partMs = 10;
    renderer.drawMs = 30;

    lab.resize({ width: 60, height: 20 });
    await settle();

    // a preview and a full frame: 2 × 500 ms of tracing. A drawing takes 30 ms
    // and is followed by 150 ms of rest, so about 8 drawings, not 100
    const draws = renderer.calls.filter((call) => call === 'draw').length;
    expect(draws).toBeGreaterThanOrEqual(4);
    expect(draws).toBeLessThanOrEqual(10);
  });

  it('only draws again when the layer changes', async () => {
    const { lab, tasks, renderers, settings } = setUp();
    lab.resize({ width: 40, height: 20 });
    await settle();
    renderers[0].calls.length = 0;
    tasks.length = 0;

    lab.updateSettings({ ...settings, layer: 'steps' });
    await settle();

    expect(tasks).toEqual([]);
    expect(renderers[0].calls).toEqual(['draw']);
  });

  it('labels the boxes for the level layer without new rays', async () => {
    const { lab, tasks, renderers, settings } = setUp();
    lab.resize({ width: 40, height: 20 });
    await settle();
    renderers[0].calls.length = 0;
    tasks.length = 0;

    lab.updateSettings({ ...settings, layer: 'level', level: 4 });
    await settle();

    expect(tasks).toEqual(['labels']);
    expect(renderers[0].calls).toEqual(['labels a', 'draw']);
  });

  it('builds only the last of several builders picked meanwhile', async () => {
    const { lab, tasks, settings } = setUp();
    lab.resize({ width: 40, height: 20 });
    lab.updateSettings(withBuilder(settings, 'a', 'hploc'));
    lab.updateSettings(withBuilder(settings, 'a', 'binned'));
    await settle();
    expect(tasks).toEqual(['load', 'a binned-2-4']);
  });

  it('shows previews while the camera moves and a full frame at rest', async () => {
    const { lab, renderers } = setUp();
    lab.resize({ width: 40, height: 20 });
    await settle();
    renderers[0].calls.length = 0;

    lab.moveCamera(orbit(CAMERA_VIEWS[0].camera, 1, 0));
    await settle();
    expect(renderers[0].calls).not.toContain('full a');
    expect(renderers[0].calls).toContain('preview a');

    jest.advanceTimersByTime(1000);
    await settle();
    expect(renderers[0].calls).toContain('full a');
  });

  it('drops a full frame the camera has left', async () => {
    const { lab, renderers } = setUp();
    lab.resize({ width: 40, height: 20 });
    await settle();
    const [renderer] = renderers;
    renderer.slow = true;
    lab.resize({ width: 60, height: 20 });
    await settle();
    renderer.release?.(); // the preview
    await settle();
    const full = renderer.requests[renderer.requests.length - 1];
    expect(full.readBack).toBe(true);
    expect(full.cancelled()).toBe(false);

    lab.moveCamera(orbit(CAMERA_VIEWS[0].camera, 1, 0));
    expect(full.cancelled()).toBe(true);
  });

  it.each([
    ['scene', { harp: false }],
    ['renderer', { renderer: 'cpu' }],
  ] as const)(
    'drops a full frame when the %s changes, and never shows its numbers',
    async (_what, change) => {
      const { lab, renderers, states, state, settings } = setUp();
      lab.resize({ width: 40, height: 20 });
      await settle();
      const [renderer] = renderers;
      renderer.slow = true;
      lab.resize({ width: 60, height: 20 });
      await settle();
      renderer.release?.(); // the preview
      await settle();
      const full = renderer.requests[renderer.requests.length - 1];
      expect(full.cancelled()).toBe(false);

      lab.updateSettings({ ...settings, ...change });
      expect(full.cancelled()).toBe(true);
      states.length = 0;
      renderer.slow = false;
      renderer.release?.();
      await settle();

      expect(state().status).toBe('ready');
      const loading = states.findIndex(({ status }) => status === 'loading');
      expect(states.slice(0, loading).some(({ sides }) => sides.a?.frame)).toBe(
        false
      );
    }
  );

  it('falls back to the CPU and says why', async () => {
    const { lab, renderers, state } = setUp({}, 'missing');
    lab.resize({ width: 40, height: 20 });
    await settle();
    expect(renderers.map(({ kind }) => kind)).toEqual(['cpu']);
    expect(state()).toMatchObject({
      status: 'ready',
      renderer: 'cpu',
      fallback: 'This browser offers no WebGPU.',
    });
  });

  it('goes on with the CPU when the GPU is lost, and back when asked', async () => {
    const { lab, renderers, lost, state, settings } = setUp();
    lab.resize({ width: 40, height: 20 });
    await settle();

    lost[0](new Error('gone'));
    await settle();
    expect(state()).toMatchObject({ renderer: 'cpu', fallback: 'gone' });
    expect(renderers[0].calls).toContain('destroy');

    lab.updateSettings({ ...settings, renderer: 'webgpu' });
    await settle();
    expect(state()).toMatchObject({ renderer: 'webgpu', fallback: null });
  });

  it('uses the CPU without a note when the visitor picks it', async () => {
    const { lab, state } = setUp({ renderer: 'cpu' });
    lab.resize({ width: 40, height: 20 });
    await settle();
    expect(state()).toMatchObject({ renderer: 'cpu', fallback: null });
  });

  it('reports a failed build and starts over with a new worker', async () => {
    const { lab, worker, startWorker, state, tasks } = setUp();
    jest.spyOn(worker, 'run').mockReturnValueOnce({
      cancel: () => undefined,
      result: Promise.reject(new WorkerError('out of memory')) as never,
    });
    lab.resize({ width: 40, height: 20 });
    await settle();
    expect(state()).toMatchObject({
      status: 'failed',
      problem: 'out of memory',
    });

    lab.restart();
    await settle();
    expect(worker.destroy).toHaveBeenCalledTimes(1);
    expect(startWorker).toHaveBeenCalledTimes(2);
    expect(state()).toMatchObject({ status: 'ready', problem: null });
    expect(tasks).toEqual(['load', 'a sbvh-2-4']);
  });

  it('traces again when the camera leaves and comes straight back', async () => {
    const { lab, renderers, state } = setUp();
    lab.resize({ width: 40, height: 20 });
    await settle();
    const [renderer] = renderers;
    renderer.slow = true;
    lab.resize({ width: 60, height: 20 });
    await settle();
    renderer.release?.(); // the preview
    await settle();
    expect(state().status).toBe('tracing');
    // nothing to read while the picture is another one
    expect(lab.inspect(0.5, 0.5)).toBeNull();

    lab.resize({ width: 40, height: 20 });
    renderer.slow = false;
    renderer.release?.();
    await settle();

    const last = renderer.requests[renderer.requests.length - 1];
    expect(last).toMatchObject({ width: 28, height: 14, readBack: true });
    expect(state().status).toBe('ready');
  });

  it('goes on with the CPU when the GPU fails in the middle of a trace', async () => {
    const { lab, renderers, state } = setUp();
    lab.resize({ width: 40, height: 20 });
    await settle();
    renderers[0].failure = new Error('mapAsync was aborted');
    lab.resize({ width: 60, height: 20 });
    await settle();
    expect(state()).toMatchObject({
      status: 'ready',
      renderer: 'cpu',
      fallback: 'mapAsync was aborted',
    });
  });

  it('tries a GPU that fails without a reason only once', async () => {
    const { lab, renderers, state } = setUp();
    lab.resize({ width: 40, height: 20 });
    await settle();
    renderers[0].failure = new Error('');
    renderers[0].requests.length = 0;
    lab.resize({ width: 60, height: 20 });
    await settle();
    expect(renderers[0].requests).toHaveLength(1);
    expect(state()).toMatchObject({
      renderer: 'cpu',
      fallback: 'The GPU stopped working.',
    });
  });

  it('takes the CPU when the GPU is lost while it starts', async () => {
    const { lab, lost, state } = setUp();
    lab.resize({ width: 40, height: 20 });
    lost[0](new Error('gone early'));
    await settle();
    expect(state()).toMatchObject({ renderer: 'cpu', fallback: 'gone early' });
  });

  it('drops the note once the visitor picks the CPU', async () => {
    const { lab, state, settings } = setUp({}, 'missing');
    lab.resize({ width: 40, height: 20 });
    await settle();
    lab.updateSettings({ ...settings, renderer: 'cpu' });
    await settle();
    expect(state()).toMatchObject({ renderer: 'cpu', fallback: null });
  });

  describe('showing the bounding boxes', () => {
    const showing = async (settings: Partial<LabSettings> = {}) => {
      const all = setUp({ boxes: true, ...settings });
      all.lab.resize({ width: 40, height: 20 });
      await settle();
      return all;
    };

    it('asks for none until they are switched on, and then for no new rays', async () => {
      const { lab, tasks, state, settings } = await showing({ boxes: false });
      expect(tasks).not.toContain('boxes');
      expect(state().boxes.a).toBeNull();
      tasks.length = 0;
      lab.updateSettings({ ...settings, boxes: true });
      await settle();
      expect(tasks).toEqual(['boxes']);
      expect(state().boxes.a).toMatchObject({ level: 8, count: 2 });
    });

    it('asks again for another level and another tree', async () => {
      const { lab, tasks, states, state, settings } = await showing();
      tasks.length = 0;
      lab.updateSettings({ ...settings, level: 3 });
      await settle();
      expect(tasks).toEqual(['boxes']);
      expect(state().boxes.a?.level).toBe(3);

      states.length = 0;
      lab.updateSettings(withBuilder({ ...settings, level: 3 }, 'a', 'hploc'));
      await settle();
      // those of the last tree do not stay over the new one
      expect(states.some(({ boxes }) => boxes.a === null)).toBe(true);
      expect(state().boxes.a).not.toBeNull();
    });

    it('shows each tree its own, and forgets those of side B', async () => {
      const { lab, state, settings } = await showing({ compare: true });
      expect(state().boxes.b).not.toBeNull();
      lab.updateSettings({ ...settings, compare: false });
      await settle();
      expect(state().boxes.b).toBeNull();
      expect(state().boxes.a).not.toBeNull();
    });

    it('forgets them when they are switched off', async () => {
      const { lab, state, settings } = await showing();
      lab.updateSettings({ ...settings, boxes: false });
      expect(state().boxes.a).toBeNull();
      lab.updateSettings({ ...settings, level: 3 });
      await settle();
      expect(state().boxes.a?.level).toBe(3);
    });

    it('drops those that arrive after they were switched off', async () => {
      const { lab, state, settings } = await showing();
      lab.updateSettings({ ...settings, level: 3 });
      lab.updateSettings({ ...settings, level: 3, boxes: false });
      await settle();
      expect(state().boxes.a).toBeNull();
    });

    it('does not wait for a slow frame', async () => {
      const { lab, renderers, tasks, state, settings } = await showing();
      renderers[0].slow = true;
      lab.moveCamera(CAMERA_VIEWS[1].camera);
      jest.advanceTimersByTime(1000);
      await settle();
      renderers[0].release?.();
      await settle();
      tasks.length = 0;
      renderers[0].calls.length = 0;
      lab.updateSettings({ ...settings, level: 3 });
      renderers[0].slow = false;
      renderers[0].release?.();
      await settle();
      expect(tasks).toEqual(['boxes']);
      // the frame that was given up is traced again
      expect(renderers[0].calls).toContain('full a');
      expect(state().boxes.a?.level).toBe(3);
      expect(state().status).toBe('ready');
    });

    it('knows the depth only from where the camera stands', async () => {
      const { lab } = await showing();
      expect(lab.depthOf('a')?.(0.5, 1)).toBe(0);
      expect(lab.depthOf('b')).toBeNull();
      lab.moveCamera(CAMERA_VIEWS[1].camera);
      expect(lab.depthOf('a')).toBeNull();
      jest.advanceTimersByTime(1000);
      await settle();
      expect(lab.depthOf('a')).not.toBeNull();
    });
  });

  describe('comparing two variants', () => {
    const compared = async () => {
      const lab = setUp({ compare: true, divider: 0.4 });
      lab.lab.resize({ width: 40, height: 20 });
      await settle();
      return lab;
    };

    it('builds and traces both, previews first', async () => {
      const { tasks, renderers, state } = await compared();
      expect(tasks).toEqual(['load', 'a sbvh-2-4', 'b binned-2-4']);
      expect(
        renderers[0].calls.filter((call) => !call.startsWith('draw'))
      ).toEqual([
        'mesh',
        'tree a',
        'tree b',
        'preview a',
        'preview b',
        'full a',
        'full b',
      ]);
      expect(state().status).toBe('ready');
      expect(state().sides.b?.variant.builder).toBe('binned');
      expect(state().sides.b?.frame).not.toBeNull();
    });

    it('only draws when the divider moves', async () => {
      const { lab, tasks, renderers, settings } = await compared();
      renderers[0].calls.length = 0;
      tasks.length = 0;
      lab.updateSettings({ ...settings, divider: 0.7 });
      await settle();
      expect(renderers[0].calls).toEqual(['draw 0.7']);
      expect(tasks).toEqual([]);
    });

    it('leaves one side alone when the other changes', async () => {
      const { lab, tasks, renderers, settings } = await compared();
      renderers[0].calls.length = 0;
      tasks.length = 0;
      lab.updateSettings(withBuilder(settings, 'b', 'hploc'));
      await settle();
      expect(tasks).toEqual(['b hploc-2-4']);
      expect(renderers[0].calls.filter((call) => call.endsWith(' a'))).toEqual(
        []
      );
    });

    it('frees the second tree when comparing ends', async () => {
      const { lab, tasks, renderers, state, settings } = await compared();
      renderers[0].calls.length = 0;
      tasks.length = 0;
      lab.updateSettings({ ...settings, compare: false });
      await settle();
      expect(tasks).toEqual(['clear']);
      expect(renderers[0].calls).toEqual(['clear b', 'draw']);
      expect(state().sides.b).toBeNull();
      expect(state().status).toBe('ready');
    });

    it('is ready when comparing ends while the second side is traced', async () => {
      const { lab, renderers, state, settings } = await compared();
      renderers[0].slow = true;
      lab.updateSettings(withBuilder(settings, 'b', 'hploc'));
      await settle();
      renderers[0].release?.(); // the preview
      await settle();
      expect(state().status).toBe('tracing');
      lab.updateSettings({ ...settings, compare: false });
      renderers[0].release?.();
      await settle();
      expect(state().status).toBe('ready');
    });

    it('gives up the second side when the first one needs its room', async () => {
      const { lab, renderers, state, settings } = await compared();
      renderers[0].noRoomFor = 'a';
      lab.updateSettings(withBuilder(settings, 'a', 'hploc'));
      await settle();
      expect(state()).toMatchObject({
        status: 'ready',
        renderer: 'webgpu',
        compareProblem: 'no memory left',
        sides: { a: { variant: { builder: 'hploc' } }, b: null },
      });
    });

    it('goes on with one side when the worker fails', async () => {
      const { lab, worker, state, settings } = await compared();
      jest.spyOn(worker, 'run').mockReturnValueOnce({
        cancel: () => undefined,
        result: Promise.reject(new WorkerError('TinyBVH stopped')) as never,
      });
      lab.updateSettings(withBuilder(settings, 'b', 'hploc'));
      await settle();
      expect(state()).toMatchObject({
        status: 'ready',
        compareProblem: 'TinyBVH stopped',
      });
    });

    it('reads the pixel of the side it points at', async () => {
      const { lab, renderers, settings } = await compared();
      renderers[0].steps = { a: 11, b: 22 };
      lab.resize({ width: 42, height: 20 });
      await settle();
      expect(lab.inspect(0.39, 0.5)?.steps).toBe(11);
      expect(lab.inspect(0.41, 0.5)?.steps).toBe(22);
      lab.updateSettings({ ...settings, compare: false });
      await settle();
      expect(lab.inspect(0.41, 0.5)?.steps).toBe(11);
    });

    it('goes on with one side when the second tree finds no room', async () => {
      const { lab, renderers, state, startWorker, settings } = setUp();
      lab.resize({ width: 40, height: 20 });
      await settle();
      renderers[0].noRoomFor = 'b';
      lab.updateSettings({ ...settings, compare: true });
      await settle();
      expect(state()).toMatchObject({
        status: 'ready',
        renderer: 'webgpu',
        compareProblem: 'no memory left',
        sides: { b: null },
      });
      expect(state().sides.a?.frame).not.toBeNull();
      expect(startWorker).toHaveBeenCalledTimes(2);
    });
  });

  describe('following a ray', () => {
    const following = async (settings: Partial<LabSettings> = {}) => {
      const page = setUp(settings);
      page.lab.resize({ width: 40, height: 20 });
      await settle();
      page.tasks.length = 0;
      page.lab.followRay(0.5, 0.25);
      await settle();
      return page;
    };

    it('records the walk of the pixel the full frame counted', async () => {
      const { tasks, state } = await following();
      expect(tasks).toEqual(['record']);
      // 40 × 20 fits the budget as 28 × 14
      expect(state().ray?.pick).toMatchObject({
        width: 28,
        height: 14,
        x: 14,
        y: 3,
      });
      expect(state().ray?.walks.a).toHaveLength(1);
      expect(state().ray?.walks.b).toBeNull();
      expect(state().ray?.ray.hits).toBe(false);
    });

    it('records both sides while comparing', async () => {
      const { tasks, state } = await following({ compare: true });
      expect(tasks).toEqual(['record', 'record']);
      expect(state().ray?.walks.a).not.toBeNull();
      expect(state().ray?.walks.b).not.toBeNull();
    });

    it('keeps the ray and records again through a new tree', async () => {
      const { lab, tasks, state, settings } = await following();
      const before = state().ray?.pick;
      lab.updateSettings(withBuilder(settings, 'a', 'hploc'));
      await settle();
      expect(tasks).toEqual(['record', 'a hploc-2-4', 'record']);
      expect(state().ray?.pick).toBe(before);
      expect(state().ray?.walks.a).not.toBeNull();
    });

    it('says when a side is recorded again, and when none is missing', async () => {
      const { lab, states, state, settings } = await following({
        compare: true,
      });
      expect(state().ray?.complete).toBe(true);
      states.length = 0;
      lab.updateSettings(withBuilder(settings, 'a', 'hploc'));
      await settle();
      const incomplete = states.filter(({ ray }) => ray && !ray.complete);
      expect(incomplete.length).toBeGreaterThan(0);
      expect(incomplete[0].ray?.walks.a).toBeNull();
      expect(incomplete[0].ray?.walks.b).not.toBeNull();
      expect(state().ray?.complete).toBe(true);

      lab.updateSettings({ ...settings, compare: false });
      await settle();
      expect(state().ray).toMatchObject({ complete: true, walks: { b: null } });
    });

    it('misses nothing once comparing ends while side B is built', async () => {
      const { lab, worker, state, settings } = await following({
        compare: true,
      });
      let built: (tree: unknown) => void = () => undefined;
      const words = new Uint32Array(16);
      jest.spyOn(worker, 'run').mockReturnValueOnce({
        cancel: () => undefined,
        result: new Promise((resolve) => (built = resolve)) as never,
      });
      lab.updateSettings(withBuilder(settings, 'b', 'hploc'));
      await settle();
      expect(state().ray?.complete).toBe(false);
      lab.updateSettings({ ...settings, compare: false });
      built({ nodes: words, slots: words, nodeCount: 1, buildMs: 3, width: 2 });
      await settle();
      expect(state().ray).toMatchObject({ complete: true, walks: { b: null } });
    });

    it('stays with the ray while the camera moves', async () => {
      const { lab, tasks, state } = await following();
      lab.moveCamera(orbit(CAMERA_VIEWS[0].camera, 1, 0));
      await settle();
      expect(tasks).toEqual(['record']);
      expect(state().ray).not.toBeNull();
    });

    it('ends with another scene, and when asked', async () => {
      const { lab, state, settings } = await following();
      lab.updateSettings({ ...settings, harp: false });
      await settle();
      expect(state().ray).toBeNull();
      lab.followRay(0.5, 0.5);
      await settle();
      expect(state().ray).not.toBeNull();
      lab.stopRay();
      expect(state().ray).toBeNull();
      expect(await lab.lookAtRay(null, null)).toBeNull();
    });

    it('lets a click through while a slow frame is traced', async () => {
      const { lab, renderers } = setUp();
      lab.resize({ width: 40, height: 20 });
      await settle();
      renderers[0].slow = true;
      lab.resize({ width: 60, height: 20 });
      await settle();
      const { requests } = renderers[0];
      expect(requests[requests.length - 1].cancelled()).toBe(false);
      lab.followRay(0.5, 0.5);
      expect(requests[requests.length - 1].cancelled()).toBe(true);
    });

    it('keeps the last ray on show until the next one is recorded', async () => {
      const { lab, states, state } = await following();
      const before = state().ray?.pick;
      states.length = 0;
      lab.followRay(0.1, 0.1);
      await settle();
      expect(states.every(({ ray }) => ray !== null)).toBe(true);
      expect(state().ray?.pick).not.toBe(before);
    });

    it('finds a camera beside the ray', async () => {
      const { lab } = await following();
      expect(await lab.lookAtRay(null, null)).toBe(CAMERA_VIEWS[2].camera);
    });

    describe('when a camera job fails', () => {
      const look = (lab: BvhLab) => lab.lookAtRay(null, null);
      const free = (lab: BvhLab) => lab.leaveTheWall(CAMERA_VIEWS[0].camera);

      /** The worker's next job fails once `fail` is called. */
      const holdNextJob = (worker: WorkerClient) => {
        let fail: (error: Error) => void = () => undefined;
        jest.spyOn(worker, 'run').mockReturnValueOnce({
          cancel: () => undefined,
          result: new Promise((_, reject) => (fail = reject)) as never,
        });
        return () => fail(new WorkerError('no room to look'));
      };

      it.each([
        ['look', look],
        ['free', free],
      ])('reports the fault of %s though nothing else runs', async (_, ask) => {
        const { lab, worker, state } = await following();
        expect(state().status).toBe('ready');
        const fail = holdNextJob(worker);
        const asked = ask(lab);
        fail();
        expect(await asked).toBeNull();
        await settle();
        expect(state()).toMatchObject({
          status: 'failed',
          problem: 'no room to look',
        });
      });

      it('reports it although a frame is being traced', async () => {
        const { lab, worker, state, renderers } = await following();
        const [renderer] = renderers;
        renderer.slow = true;
        lab.resize({ width: 60, height: 20 });
        await settle();
        const fail = holdNextJob(worker);
        const asked = look(lab);
        fail();
        await asked;
        renderer.slow = false;
        renderer.release?.();
        await settle();
        expect(state()).toMatchObject({
          status: 'failed',
          problem: 'no room to look',
        });
      });

      it('goes on with one side while comparing', async () => {
        const { lab, worker, startWorker, state } = await following({
          compare: true,
        });
        const fail = holdNextJob(worker);
        const asked = look(lab);
        fail();
        await asked;
        await settle();
        expect(state()).toMatchObject({
          status: 'ready',
          compareProblem: 'no room to look',
          sides: { b: null },
        });
        expect(startWorker).toHaveBeenCalledTimes(2);
      });

      it('goes on with one side when the renderer is changed meanwhile', async () => {
        const { lab, worker, state, settings } = await following({
          compare: true,
        });
        const fail = holdNextJob(worker);
        const asked = look(lab);
        lab.updateSettings({ ...settings, renderer: 'cpu' });
        fail();
        await asked;
        await settle();
        expect(state()).toMatchObject({
          status: 'ready',
          renderer: 'cpu',
          compareProblem: 'no room to look',
        });
      });

      it('reports it although the stage has no size', async () => {
        const { lab, worker, state } = await following();
        const fail = holdNextJob(worker);
        const asked = look(lab);
        lab.resize({ width: 0, height: 0 });
        fail();
        await asked;
        await settle();
        expect(state().status).toBe('failed');
      });

      it('starts over after the fault', async () => {
        const { lab, worker, state } = await following();
        const fail = holdNextJob(worker);
        const asked = look(lab);
        fail();
        await asked;
        await settle();
        expect(state().status).toBe('failed');
        lab.restart();
        await settle();
        expect(state()).toMatchObject({ status: 'ready', problem: null });
      });

      it('stays quiet when the worker was replaced meanwhile', async () => {
        const { lab, worker, startWorker, state, states } = await following();
        startWorker.mockReturnValue(setUp().worker);
        const fail = holdNextJob(worker);
        const asked = look(lab);
        states.length = 0;
        lab.restart();
        fail();
        expect(await asked).toBeNull();
        await settle();
        expect(states.some(({ status }) => status === 'failed')).toBe(false);
        expect(state().status).toBe('ready');
      });

      it('forgets a fault not yet reported when it starts over', async () => {
        const { lab, worker, state, states, renderers } = await following();
        const [renderer] = renderers;
        renderer.slow = true;
        lab.resize({ width: 60, height: 20 });
        await settle();
        const fail = holdNextJob(worker);
        const asked = look(lab);
        fail();
        await asked;
        states.length = 0;
        lab.restart();
        renderer.release?.();
        await settle();
        expect(states.some(({ status }) => status === 'failed')).toBe(false);
        expect(state().status).toBe('ready');
      });

      it('stays quiet once the lab is closed', async () => {
        const { lab, worker, states } = await following();
        const fail = holdNextJob(worker);
        const asked = look(lab);
        states.length = 0;
        lab.destroy();
        fail();
        expect(await asked).toBeNull();
        await settle();
        expect(states).toEqual([]);
      });
    });
  });

  describe('with the full light', () => {
    const many = async () => {
      for (let turn = 0; turn < 8; turn++) {
        await settle();
      }
    };
    /** a page at rest with all its passes */
    async function lit(settings: Partial<LabSettings> = {}) {
      const page = setUp({ light: 'full', passes: 8, ...settings });
      page.lab.resize({ width: 40, height: 20 });
      await many();
      return { ...page, renderer: page.renderers[0] };
    }
    const count = (calls: string[], call: string) =>
      calls.filter((given) => given === call).length;

    it('shows a small picture first, then adds passes up to the limit', async () => {
      const { renderer, state } = await lit();
      expect(renderer.calls.slice(2, 9)).toEqual([
        'preview a',
        // not drawn before: it would flash up in the simple light
        'glimpse a',
        'draw',
        'full a',
        'draw',
        'first a',
        'draw',
      ]);
      expect(count(renderer.calls, 'pass a')).toBe(7);
      expect(state()).toMatchObject({
        status: 'ready',
        light: 'full',
        sides: { a: { passes: 8, light: { raysPerPixel: 2 } } },
      });
      // each pass is another sample
      const seeds = renderer.lights.slice(1).map(({ light }) => light[15]);
      expect(seeds).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    });

    it('leaves the GPU alone after the last pass, until something changes', async () => {
      const { lab, renderer, settings } = await lit();
      renderer.calls.length = 0;
      jest.advanceTimersByTime(60_000);
      await many();
      expect(renderer.calls).toEqual([]);

      const begins = async (change: () => void) => {
        renderer.calls.length = 0;
        change();
        jest.advanceTimersByTime(1000);
        await many();
        expect(count(renderer.calls, 'first a')).toBe(1);
        expect(count(renderer.calls, 'pass a')).toBe(7);
      };
      await begins(() => lab.moveCamera(orbit(CAMERA_VIEWS[0].camera, 1, 0)));
      await begins(() => lab.resize({ width: 44, height: 20 }));
      await begins(() => lab.updateSettings({ ...settings, bounces: 2 }));
      await begins(() =>
        lab.updateSettings(
          withBuilder({ ...settings, bounces: 2 }, 'a', 'hploc')
        )
      );
    });

    it('needs no new passes for another layer, and goes on for more', async () => {
      const { lab, renderer, settings } = await lit();
      renderer.calls.length = 0;
      lab.updateSettings({ ...settings, layer: 'allSteps' });
      await many();
      expect(renderer.calls).toEqual(['draw']);
      lab.updateSettings({ ...settings, passes: 16 });
      await many();
      expect(count(renderer.calls, 'pass a')).toBe(8);
      expect(renderer.calls).not.toContain('first a');
    });

    it('is ready with the first pass, and counts the others', async () => {
      const { states } = await lit();
      const ready = states.findIndex(({ status }) => status === 'ready');
      expect(states[ready].sides.a?.passes).toBe(1);
      expect(states.slice(ready).every((s) => s.status === 'ready')).toBe(true);
    });

    it('lets both sides take turns', async () => {
      const { renderer } = await lit({ compare: true });
      const passes = renderer.calls.filter((call) => /first|pass/.test(call));
      expect(passes.slice(0, 4)).toEqual([
        'first a',
        'first b',
        'pass a',
        'pass b',
      ]);
      expect(passes).toHaveLength(16);
    });

    it('shows one small pass per picture while the camera moves', async () => {
      const { lab, renderer } = await lit();
      renderer.calls.length = 0;
      lab.moveCamera(orbit(CAMERA_VIEWS[0].camera, 1, 0));
      await many();
      expect(renderer.calls).toEqual(['preview a', 'glimpse a', 'draw']);
    });

    it('lets a click interrupt a pass, and takes another sample after it', async () => {
      const { lab, renderer, settings, tasks } = await lit();
      renderer.slowLight = true;
      lab.updateSettings({ ...settings, passes: 16 });
      await settle();
      const interrupted = renderer.lights[renderer.lights.length - 1];
      expect(interrupted.cancelled()).toBe(false);
      lab.followRay(0.5, 0.5);
      expect(interrupted.cancelled()).toBe(true);
      renderer.slowLight = false;
      renderer.release?.();
      await many();
      expect(tasks).toContain('record');
      const next = renderer.lights[renderer.lights.indexOf(interrupted) + 1];
      expect(next.first).toBe(false);
      expect(next.light[15]).toBe(interrupted.light[15] + 1);
    });

    it('counts the passes again after a short look elsewhere', async () => {
      const { lab, renderer, state } = await lit();
      const home = CAMERA_VIEWS[0].camera;
      renderer.slow = true;
      lab.moveCamera(orbit(home, 1, 0));
      await settle();
      // back before the other view has any light
      lab.moveCamera(home);
      renderer.slow = false;
      renderer.release?.();
      await many();
      jest.advanceTimersByTime(1000);
      await many();
      expect(state().status).toBe('ready');
      expect(state().sides.a).toMatchObject({
        passes: 8,
        light: { raysPerPixel: 2 },
      });
    });

    it('keeps the passes while the simple light is on', async () => {
      const { lab, renderer, settings, state } = await lit();
      renderer.calls.length = 0;
      lab.updateSettings({ ...settings, light: 'simple' });
      await many();
      expect(state().light).toBe('simple');
      lab.updateSettings(settings);
      await many();
      expect(renderer.calls).toEqual(['draw', 'draw']);
    });

    it('goes back to the simple light where nobody chose the slow one', async () => {
      const slow = setUp({ light: 'auto', passes: 8 });
      slow.lab.resize({ width: 40, height: 20 });
      await Promise.resolve();
      await Promise.resolve();
      slow.renderers[0].lightMs = 5000;
      await many();
      expect(slow.state()).toMatchObject({ status: 'ready', light: 'simple' });
      expect(slow.state().lightProblem).toContain('too slow');
      const { calls } = slow.renderers[0];
      expect(count(calls, 'glimpse a')).toBe(1);
      expect(calls).not.toContain('first a');

      // whoever asks for it gets it, however slow
      slow.lab.updateSettings({ ...slow.settings, light: 'full' });
      await many();
      expect(slow.state()).toMatchObject({ light: 'full', lightProblem: null });
      expect(count(calls, 'pass a')).toBe(7);
    });

    it('is simple on the CPU unless the visitor chose the full light', async () => {
      const auto = await lit({ light: 'auto' });
      expect(auto.state().light).toBe('full');
      auto.lost[0](new Error('gone'));
      await many();
      expect(auto.state()).toMatchObject({
        renderer: 'cpu',
        light: 'simple',
        lightProblem: null,
      });
      const chosen = await lit({ light: 'full' });
      chosen.lost[0](new Error('gone'));
      await many();
      expect(chosen.state()).toMatchObject({
        renderer: 'cpu',
        light: 'full',
        sides: { a: { passes: 8 } },
      });
    });

    it('goes on in the simple light when there is no memory for the full one', async () => {
      const { lab, renderer, settings, state } = await lit();
      renderer.lightFailure = new NoRoomError('no memory left');
      lab.updateSettings({ ...settings, bounces: 1 });
      await many();
      expect(state()).toMatchObject({
        status: 'ready',
        renderer: 'webgpu',
        light: 'simple',
      });
      expect(state().lightProblem).toContain('no memory');
    });

    it('shows pictures while the camera moves faster than they are made', async () => {
      const { lab, renderer } = await lit({ compare: true });
      renderer.calls.length = 0;
      renderer.slow = true;
      let camera = CAMERA_VIEWS[0].camera;
      for (let move = 0; move < 20; move++) {
        // arrives while a picture is being made
        lab.moveCamera((camera = orbit(camera, 0.1, 0)));
        renderer.release?.();
        await settle();
      }
      const draws = count(renderer.calls, 'draw 0.5');
      expect(draws).toBeGreaterThan(5);
      // drawn once both sides have their light
      expect(count(renderer.calls, 'glimpse b')).toBe(draws);
    });

    it('draws another layer at once, in the middle of a slow pass', async () => {
      const { lab, renderer, settings } = await lit();
      renderer.slowLight = true;
      lab.updateSettings({ ...settings, passes: 16 });
      await settle();
      const running = renderer.lights[renderer.lights.length - 1];
      renderer.calls.length = 0;
      lab.updateSettings({ ...settings, passes: 16, layer: 'depth' });
      expect(running.cancelled()).toBe(false);
      expect(renderer.calls).toEqual(['draw']);
      expect(running.cancelled()).toBe(false);
      expect(renderer.calls).toEqual(['draw']);
      // the boxes of the level layer have to be labelled first
      lab.updateSettings({ ...settings, passes: 16, layer: 'level' });
      expect(running.cancelled()).toBe(true);
      renderer.slowLight = false;
      renderer.release?.();
      await many();
    });

    it('does not take the compiling of the shader for a slow GPU', async () => {
      const page = setUp({ light: 'auto', passes: 8 });
      page.lab.resize({ width: 40, height: 20 });
      await Promise.resolve();
      await Promise.resolve();
      page.renderers[0].compileMs = 9000;
      await many();
      expect(page.state()).toMatchObject({ light: 'full', lightProblem: null });
    });

    it('does not show numbers of a light that changed while they were read', async () => {
      const { lab, renderer, settings, states, state } = await lit();
      states.length = 0;
      renderer.readingBack = () => {
        renderer.readingBack = null;
        states.length = 0;
        lab.updateSettings({ ...settings, bounces: 8 });
      };
      lab.updateSettings({ ...settings, bounces: 2 });
      await many();
      // passes 1 to 8 with 8 bounces; the one with 2 would be counted before
      const counted = states
        .map(({ sides }) => sides.a?.passes ?? 0)
        .filter((passes, at, all) => passes !== all[at - 1]);
      expect(counted).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
      expect(state().sides.a?.light).not.toBeNull();
    });

    it('says that it traces until the first pass is there', async () => {
      const { lab, renderer, settings, state } = await lit({ light: 'simple' });
      expect(state().status).toBe('ready');
      renderer.slowLight = true;
      lab.updateSettings({ ...settings, light: 'full' });
      await settle();
      expect(state().status).toBe('tracing');
      renderer.slowLight = false;
      renderer.release?.();
      await many();
      expect(state().status).toBe('ready');
    });
  });
});
