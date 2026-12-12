import { DEFAULT_FLUID_CONFIG } from './config';
import {
  FluidCanvas,
  FluidSimulation,
  FrameScheduler,
  MAX_SPLATS_PER_FRAME,
} from './fluid-simulation';
import { FakeBackend } from './testing/fake-backend';

/** Frames on demand: `frame(ms)` runs the pending callback at that time. */
class ManualFrames implements FrameScheduler {
  private pending = new Map<number, (time: number) => void>();
  private next = 1;

  public get scheduled(): number {
    return this.pending.size;
  }

  public request(callback: (time: number) => void): number {
    const handle = this.next++;
    this.pending.set(handle, callback);
    return handle;
  }

  public cancel(handle: number): void {
    this.pending.delete(handle);
  }

  public frame(time: number): void {
    const callbacks = [...this.pending.values()];
    this.pending.clear();
    for (const callback of callbacks) {
      callback(time);
    }
  }
}

function setUp(config: object = { ambientSplatRate: 0 }) {
  const canvas: { -readonly [K in keyof FluidCanvas]: FluidCanvas[K] } = {
    clientWidth: 400,
    clientHeight: 200,
    width: 0,
    height: 0,
  };
  const backend = new FakeBackend();
  const frames = new ManualFrames();
  const errors: Error[] = [];
  const stats: number[] = [];
  const simulation = new FluidSimulation(canvas, backend, {
    config,
    scheduler: frames,
    random: () => 0.5,
    pixelRatio: () => 2,
    onError: (error) => errors.push(error),
    onStats: (s) => stats.push(s.framesPerSecond),
  });
  return { canvas, backend, frames, errors, stats, simulation };
}

describe('FluidSimulation', () => {
  it('sizes the canvas and the grids on the first frame', () => {
    const { canvas, backend, frames, simulation } = setUp({
      ambientSplatRate: 0,
      maxPixelRatio: 1.5,
      simResolution: 64,
      dyeResolution: 256,
    });
    simulation.start();
    frames.frame(0);
    expect(canvas).toMatchObject({ width: 600, height: 300 });
    expect(backend.callsOf('resize')[0].sizes).toEqual({
      canvas: { width: 600, height: 300 },
      sim: { width: 128, height: 64 },
      dye: { width: 512, height: 256 },
    });
  });

  it('keeps the dye at most as fine as the canvas', () => {
    const { backend, frames, simulation, canvas } = setUp({
      ambientSplatRate: 0,
      dyeResolution: 2048,
      maxPixelRatio: 1,
    });
    canvas.clientHeight = 100;
    simulation.start();
    frames.frame(0);
    expect(backend.callsOf('resize')[0].sizes.dye.height).toBe(100);
    expect(backend.callsOf('resize')[0].sizes.sim.height).toBe(100);
  });

  it('runs the step plan, then draws and flushes, every frame', () => {
    const { backend, frames, simulation } = setUp({
      ambientSplatRate: 0,
      vorticity: 0,
      viscosity: 0,
    });
    simulation.start();
    frames.frame(0);
    const order = backend.calls
      .filter((call) => call.type !== 'resize')
      .map((call) => (call.type === 'pass' ? call.pass : call.type));
    expect(order).toEqual([
      'divergence',
      'pressure-decay',
      'pressure',
      'gradient-subtract',
      'advect-velocity',
      'advect-dye',
      'render',
      'flush',
    ]);
    expect(frames.scheduled).toBe(1);
  });

  it('applies a config change on the next frame, without resizing', () => {
    const { backend, frames, simulation } = setUp();
    simulation.start();
    frames.frame(0);
    backend.clear();
    simulation.updateConfig({ vorticity: 42, background: '#123456' });
    frames.frame(16);
    expect(
      backend.callsOf('pass').find((call) => call.pass === 'vorticity')?.context
        .config.vorticity
    ).toBe(42);
    expect(backend.callsOf('render')[0].config.background).toBe('#123456');
    expect(backend.callsOf('resize')).toHaveLength(0);
  });

  it('clamps a config change and keeps valid settings on garbage', () => {
    const { simulation } = setUp();
    simulation.updateConfig({ vorticity: 1e9, background: 'nope' } as never);
    expect(simulation.config.vorticity).toBe(60);
    expect(simulation.config.background).toBe(DEFAULT_FLUID_CONFIG.background);
  });

  it('reallocates the grids when a resolution changes', () => {
    const { backend, frames, simulation } = setUp();
    simulation.start();
    frames.frame(0);
    simulation.updateConfig({ simResolution: 32 });
    frames.frame(16);
    expect(backend.callsOf('resize')).toHaveLength(2);
    expect(backend.callsOf('resize')[1].sizes.sim.height).toBe(32);
  });

  it('applies queued splats once, with the force and the canvas aspect', () => {
    const { backend, frames, simulation } = setUp({
      ambientSplatRate: 0,
      splatForce: 1000,
    });
    simulation.addSplat({ x: 0.5, y: 0.5, dx: 0.01, dy: 0, colorSeed: 0 });
    simulation.start();
    frames.frame(0);
    frames.frame(16);
    const splats = backend.callsOf('splat');
    expect(splats).toHaveLength(1);
    expect(splats[0].splat.dx).toBeCloseTo(10);
  });

  it('spreads a flood of splats over frames', () => {
    const { backend, frames, simulation } = setUp();
    simulation.randomSplats(MAX_SPLATS_PER_FRAME + 5);
    simulation.start();
    frames.frame(0);
    expect(backend.callsOf('splat')).toHaveLength(MAX_SPLATS_PER_FRAME);
    frames.frame(16);
    expect(backend.callsOf('splat')).toHaveLength(MAX_SPLATS_PER_FRAME + 5);
  });

  it('bursts a ring of splats pushing outwards', () => {
    const { backend, frames, simulation } = setUp();
    simulation.burst(0.5, 0.5, 0);
    simulation.start();
    frames.frame(0);
    const splats = backend.callsOf('splat').map((call) => call.splat);
    expect(splats.length).toBeGreaterThan(2);
    const totalPush = splats.reduce((sum, splat) => sum + splat.dx, 0);
    expect(totalPush).toBeCloseTo(0);
  });

  it('drops ambient splats at their rate', () => {
    const { backend, frames, simulation } = setUp({ ambientSplatRate: 5 });
    simulation.start();
    for (let i = 0; i <= 30; i++) {
      frames.frame(i * (1000 / 30));
    }
    expect(backend.callsOf('splat').length).toBeGreaterThanOrEqual(4);
  });

  it('clamps a long pause to one short step', () => {
    const { backend, frames, simulation } = setUp();
    simulation.start();
    frames.frame(0);
    backend.clear();
    frames.frame(10_000);
    expect(backend.callsOf('pass')[0].context.dt).toBeCloseTo(1 / 30);
  });

  it('stops scheduling when stopped and frees the GPU when destroyed', () => {
    const { backend, frames, simulation } = setUp();
    simulation.start();
    expect(simulation.running).toBe(true);
    simulation.stop();
    expect(frames.scheduled).toBe(0);
    expect(simulation.running).toBe(false);
    simulation.start();
    simulation.destroy();
    simulation.destroy();
    expect(frames.scheduled).toBe(0);
    expect(backend.callsOf('destroy')).toHaveLength(1);
    simulation.start();
    expect(frames.scheduled).toBe(0);
  });

  it('stops and reports once when a frame fails', () => {
    const { backend, frames, errors, simulation } = setUp();
    backend.failNextRender = new Error('device lost');
    simulation.start();
    frames.frame(0);
    expect(errors.map((error) => error.message)).toEqual(['device lost']);
    expect(frames.scheduled).toBe(0);
    simulation.fail(new Error('again'));
    simulation.start();
    expect(errors).toHaveLength(1);
    expect(frames.scheduled).toBe(0);
  });

  it('reports the frame rate about once a second', () => {
    const { frames, stats, simulation } = setUp();
    simulation.start();
    for (let i = 0; i <= 60; i++) {
      frames.frame(i * (1000 / 60));
    }
    expect(stats).toHaveLength(1);
    expect(stats[0]).toBeCloseTo(61, 0);
    expect(simulation.framesPerSecond).toBe(stats[0]);
  });

  it('counts the frame rate afresh after a pause', () => {
    const { frames, stats, simulation } = setUp();
    simulation.start();
    for (let i = 0; i <= 30; i++) {
      frames.frame(i * (1000 / 60));
    }
    simulation.stop();
    simulation.start();
    const resumedAt = 5000;
    for (let i = 0; i <= 60; i++) {
      frames.frame(resumedAt + i * (1000 / 60));
    }
    expect(stats).toHaveLength(1);
    expect(stats[0]).toBeCloseTo(61, 0);
  });
});
