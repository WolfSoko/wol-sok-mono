import { BvhLab, LabState } from './bvh-lab';
import { CAMERA_VIEWS, orbit } from './camera';
import { HitImage } from './hits';
import { FrameRequest, RendererKind, SceneRenderer } from './renderer';
import { defaultSettings, LabSettings } from './settings';
import { WorkerClient, WorkerError } from './worker/worker-client';

class FakeRenderer implements SceneRenderer {
  public readonly pixelBudget = 400;
  public readonly calls: string[] = [];
  public readonly requests: FrameRequest[] = [];
  /** holds a trace back until it is called */
  public release: (() => void) | null = null;
  public slow = false;
  /** what the next trace fails with, as a lost GPU does */
  public failure: Error | null = null;

  public constructor(public readonly kind: RendererKind) {}

  public setMesh = () => this.calls.push('mesh');
  public setTree = () => this.calls.push('tree');
  public setLabels = () => this.calls.push('labels');
  public draw = () => this.calls.push('draw');
  public destroy = () => this.calls.push('destroy');

  public async trace(request: FrameRequest) {
    this.calls.push(request.readBack ? 'full' : 'preview');
    this.requests.push(request);
    if (this.slow) {
      await new Promise<void>((resolve) => (this.release = resolve));
    }
    if (this.failure) {
      throw this.failure;
    }
    return request.cancelled()
      ? null
      : { image: new HitImage(request.width, request.height), traceMs: 10 };
  }
}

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
  const run = (task: { kind: string; builder?: string }) => {
    tasks.push(task.builder ?? task.kind);
    const words = new Uint32Array(16);
    return {
      cancel: () => undefined,
      result: Promise.resolve(
        {
          load: { triangleCount: 5, vertices: words, attributes: words },
          build: { nodes: words, slots: words, nodeCount: 1, buildMs: 3 },
          labels: words,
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
  const first = { ...defaultSettings(), ...settings };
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

describe('BvhLab', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('waits for a stage, then loads, builds and traces', async () => {
    const { lab, tasks, renderers, state } = setUp();
    lab.updateSettings(defaultSettings());
    await settle();
    expect(tasks).toEqual([]);

    lab.resize({ width: 40, height: 20 });
    await settle();

    expect(tasks).toEqual(['load', 'sbvh']);
    expect(renderers[0].calls).toEqual([
      'mesh',
      'tree',
      'preview',
      'draw',
      'full',
      'draw',
    ]);
    expect(state()).toMatchObject({ status: 'ready', renderer: 'webgpu' });
    expect(state().raysPerSecond).toBeGreaterThan(0);
    expect(lab.inspect(0.5, 0.5)).not.toBeNull();
    expect(lab.inspect(1.2, 0.5)).toBeNull();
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
    expect(renderers[0].calls).toEqual(['labels', 'draw']);
  });

  it('builds only the last of several builders picked meanwhile', async () => {
    const { lab, tasks, settings } = setUp();
    lab.resize({ width: 40, height: 20 });
    lab.updateSettings({ ...settings, builder: 'hploc' });
    lab.updateSettings({ ...settings, builder: 'binned' });
    await settle();
    expect(tasks).toEqual(['load', 'binned']);
  });

  it('shows previews while the camera moves and a full frame at rest', async () => {
    const { lab, renderers } = setUp();
    lab.resize({ width: 40, height: 20 });
    await settle();
    renderers[0].calls.length = 0;

    lab.moveCamera(orbit(CAMERA_VIEWS[0].camera, 1, 0));
    await settle();
    expect(renderers[0].calls).not.toContain('full');
    expect(renderers[0].calls).toContain('preview');

    jest.advanceTimersByTime(1000);
    await settle();
    expect(renderers[0].calls).toContain('full');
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
    expect(tasks).toEqual(['load', 'sbvh']);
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
});
