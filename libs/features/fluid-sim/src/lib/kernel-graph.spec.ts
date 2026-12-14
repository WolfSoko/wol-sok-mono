import { DEFAULT_FLUID_CONFIG } from './config';
import { GridSize } from './grid';
import {
  FluidKernel,
  GridChannels,
  KernelDevice,
  KernelGraph,
  KernelParams,
} from './kernel-graph';

interface FakeGrid {
  readonly name: string;
  readonly size: GridSize;
  readonly channels: GridChannels;
}

interface Dispatch {
  readonly kernel: FluidKernel;
  readonly params: KernelParams;
  readonly a: string;
  readonly b?: string;
  readonly output: string;
}

class FakeDevice implements KernelDevice<FakeGrid> {
  public readonly dispatches: Dispatch[] = [];
  public readonly destroyed: string[] = [];
  private created = 0;

  public createGrid(size: GridSize, channels: GridChannels): FakeGrid {
    return { name: `g${this.created++}`, size, channels };
  }

  public destroyGrid(grid: FakeGrid): void {
    this.destroyed.push(grid.name);
  }

  public dispatch(
    kernel: FluidKernel,
    params: KernelParams,
    a: FakeGrid,
    b: FakeGrid | undefined,
    output: FakeGrid
  ): void {
    this.dispatches.push({
      kernel,
      params,
      a: a.name,
      b: b?.name,
      output: output.name,
    });
  }
}

const SIZES = {
  canvas: { width: 400, height: 200 },
  sim: { width: 256, height: 128 },
  dye: { width: 1024, height: 512 },
};
const CONTEXT = { dt: 1 / 60, config: DEFAULT_FLUID_CONFIG };

function setUp(): { device: FakeDevice; graph: KernelGraph<FakeGrid> } {
  const device = new FakeDevice();
  const graph = new KernelGraph(device);
  graph.resize(SIZES);
  return { device, graph };
}

describe('KernelGraph', () => {
  it('needs grids before it runs', () => {
    const graph = new KernelGraph(new FakeDevice());
    expect(() => graph.runPass('curl', 1, CONTEXT)).toThrow(/resize/);
  });

  it('allocates the velocity grids at the sim size and the dye at its own', () => {
    const { graph } = setUp();
    expect(graph.dye.size).toEqual(SIZES.dye);
    expect(graph.dye.channels).toBe(4);
    expect(graph.dyeTexel).toEqual([1 / 1024, 1 / 512]);
  });

  it('splats velocity and dye, each from its read grid into its write grid', () => {
    const { device, graph } = setUp();
    const dyeBefore = graph.dye.name;
    graph.splat({
      x: 0.2,
      y: 0.3,
      dx: 5,
      dy: 6,
      color: [1, 0.5, 0],
      radius: 0.01,
    });
    expect(device.dispatches.map((d) => d.kernel)).toEqual(['splat', 'splat']);
    expect(device.dispatches[0].params).toMatchObject({
      point: [0.2, 0.3],
      value: [5, 6, 0, 0],
      radius: 0.01,
      aspect: 2,
    });
    expect(device.dispatches[1].params.value).toEqual([1, 0.5, 0, 0]);
    expect(device.dispatches[1].a).toBe(dyeBefore);
    expect(graph.dye.name).toBe(device.dispatches[1].output);
  });

  it('ping-pongs the pressure through its iterations with one params object', () => {
    const { device, graph } = setUp();
    graph.runPass('pressure', 4, CONTEXT);
    const outputs = device.dispatches.map((d) => d.output);
    expect(device.dispatches.map((d) => d.kernel)).toEqual(
      Array(4).fill('pressure')
    );
    expect(outputs[0]).toBe(outputs[2]);
    expect(outputs[1]).toBe(outputs[3]);
    expect(outputs[0]).not.toBe(outputs[1]);
    expect(new Set(device.dispatches.map((d) => d.params)).size).toBe(1);
    expect(new Set(device.dispatches.map((d) => d.b)).size).toBe(1);
  });

  it('diffuses from the velocity before the pass and ends in the velocity', () => {
    const { device, graph } = setUp();
    graph.runPass('vorticity', 1, CONTEXT);
    const velocity = device.dispatches[0].output;
    device.dispatches.length = 0;
    graph.runPass('diffuse', 3, {
      ...CONTEXT,
      config: { ...DEFAULT_FLUID_CONFIG, viscosity: 0.5 },
    });
    expect(
      device.dispatches.every((d) => d.kernel === 'diffuse' && d.a === velocity)
    ).toBe(true);
    expect(device.dispatches[0].b).toBe(velocity);
    expect(device.dispatches[1].b).toBe(device.dispatches[0].output);
    expect(device.dispatches[2].b).toBe(device.dispatches[1].output);
    expect(device.dispatches[0].params.amount).toBeGreaterThan(0);
    // the velocity read next is what the last iteration wrote
    device.dispatches.length = 0;
    graph.runPass('divergence', 1, CONTEXT);
    expect(device.dispatches[0].a).not.toBe(velocity);
  });

  it('gives every pass its setting', () => {
    const { device, graph } = setUp();
    const config = {
      ...DEFAULT_FLUID_CONFIG,
      vorticity: 17,
      pressure: 0.4,
      velocityDissipation: 0.3,
      dyeDissipation: 2,
    };
    for (const pass of [
      'vorticity',
      'pressure-decay',
      'advect-velocity',
      'advect-dye',
    ] as const) {
      graph.runPass(pass, 1, { dt: 0.01, config });
    }
    const [vorticity, decay, velocity, dye] = device.dispatches;
    expect(vorticity).toMatchObject({
      kernel: 'vorticity',
      params: { amount: 17, dt: 0.01 },
    });
    expect(decay).toMatchObject({ kernel: 'scale', params: { amount: 0.4 } });
    expect(velocity).toMatchObject({
      kernel: 'advect',
      params: { dissipation: 0.3 },
    });
    expect(dye).toMatchObject({ kernel: 'advect', params: { dissipation: 2 } });
    expect(velocity.a).toBe(velocity.b);
    expect(dye.b).not.toBe(dye.a);
    expect(dye.params.texel).toEqual([1 / 256, 1 / 128]);
  });

  it('frees every grid on resize and destroy', () => {
    const { device, graph } = setUp();
    graph.resize(SIZES);
    expect(device.destroyed).toHaveLength(10);
    graph.destroy();
    expect(device.destroyed).toHaveLength(20);
    graph.destroy();
    expect(device.destroyed).toHaveLength(20);
  });
});
