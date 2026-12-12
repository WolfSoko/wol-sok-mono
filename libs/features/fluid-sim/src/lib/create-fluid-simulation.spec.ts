import {
  FluidBackendFactory,
  FluidBackendKind,
  FluidUnsupportedError,
} from './backend';
import { createFluidSimulation } from './create-fluid-simulation';
import { FakeBackend } from './testing/fake-backend';

function factories(available: readonly FluidBackendKind[]) {
  const tried: FluidBackendKind[] = [];
  const lost: Record<string, (error: Error) => void> = {};
  const make =
    (kind: FluidBackendKind): FluidBackendFactory =>
    async (_canvas, onLost) => {
      tried.push(kind);
      if (!available.includes(kind)) {
        throw new Error(`${kind} missing`);
      }
      lost[kind] = onLost;
      return new FakeBackend(kind);
    };
  return {
    tried,
    lost,
    factories: { webgpu: make('webgpu'), webgl2: make('webgl2') },
  };
}

describe('createFluidSimulation', () => {
  const canvas = document.createElement('canvas');

  it('takes WebGPU first on auto', async () => {
    const setup = factories(['webgpu', 'webgl2']);
    const simulation = await createFluidSimulation(canvas, {
      factories: setup.factories,
    });
    expect(simulation.backendKind).toBe('webgpu');
    expect(setup.tried).toEqual(['webgpu']);
  });

  it('falls back to WebGL2 where WebGPU is missing', async () => {
    const setup = factories(['webgl2']);
    const simulation = await createFluidSimulation(canvas, {
      factories: setup.factories,
    });
    expect(simulation.backendKind).toBe('webgl2');
    expect(setup.tried).toEqual(['webgpu', 'webgl2']);
  });

  it('tries only a forced backend', async () => {
    const setup = factories(['webgpu', 'webgl2']);
    const simulation = await createFluidSimulation(canvas, {
      backend: 'webgl2',
      factories: setup.factories,
    });
    expect(simulation.backendKind).toBe('webgl2');
    expect(setup.tried).toEqual(['webgl2']);
  });

  it('rejects with every cause when nothing runs', async () => {
    const setup = factories([]);
    const created = createFluidSimulation(canvas, {
      factories: setup.factories,
    });
    await expect(created).rejects.toBeInstanceOf(FluidUnsupportedError);
    await expect(created).rejects.toThrow(/webgpu missing; webgl2 missing/);
  });

  it('passes the initial config on and reports a lost GPU', async () => {
    const setup = factories(['webgl2']);
    const errors: Error[] = [];
    const simulation = await createFluidSimulation(canvas, {
      backend: 'webgl2',
      config: { vorticity: 3 },
      onError: (error) => errors.push(error),
      factories: setup.factories,
    });
    expect(simulation.config.vorticity).toBe(3);
    setup.lost['webgl2'](new Error('context lost'));
    expect(errors.map((error) => error.message)).toEqual(['context lost']);
  });

  it('moves on to the next backend when a GPU is lost while starting', async () => {
    const backends: FakeBackend[] = [];
    const lostAtOnce: FluidBackendFactory = async (_canvas, onLost) => {
      onLost(new Error('device lost while starting'));
      const backend = new FakeBackend('webgpu');
      backends.push(backend);
      return backend;
    };
    const errors: Error[] = [];
    const setup = factories(['webgl2']);
    const simulation = await createFluidSimulation(canvas, {
      onError: (error) => errors.push(error),
      factories: { ...setup.factories, webgpu: lostAtOnce },
    });
    expect(simulation.backendKind).toBe('webgl2');
    expect(backends[0].calls).toContainEqual({ type: 'destroy' });
    expect(errors).toEqual([]);
  });

  it('rejects a forced backend whose GPU is lost while starting', async () => {
    const lostAtOnce: FluidBackendFactory = async (_canvas, onLost) => {
      onLost(new Error('device lost while starting'));
      return new FakeBackend('webgpu');
    };
    const created = createFluidSimulation(canvas, {
      backend: 'webgpu',
      factories: { webgpu: lostAtOnce, webgl2: lostAtOnce },
    });
    await expect(created).rejects.toThrow(/device lost while starting/);
  });

  it('names only the backends it tried when a forced one fails', async () => {
    const setup = factories(['webgl2']);
    const created = createFluidSimulation(canvas, {
      backend: 'webgpu',
      factories: setup.factories,
    });
    await expect(created).rejects.toThrow(/webgpu missing/);
    await expect(created).rejects.not.toThrow(/WebGL2/);
  });
});
