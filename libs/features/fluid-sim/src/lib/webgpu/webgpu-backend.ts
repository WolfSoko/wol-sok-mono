import {
  FluidBackend,
  FluidBackendFactory,
  FluidSizes,
  PassContext,
} from '../backend';
import { parseHexColor } from '../color';
import { FluidConfig } from '../config';
import { MAX_SPLATS_PER_FRAME } from '../fluid-simulation';
import { GridSize } from '../grid';
import {
  FLUID_KERNELS,
  FluidKernel,
  KernelDevice,
  KernelGraph,
  KernelParams,
} from '../kernel-graph';
import { Splat } from '../splats';
import { FluidPass } from '../step-plan';
import {
  DISPLAY_PARAMS_BYTES,
  KERNEL_PARAMS_BYTES,
  WEBGPU_DISPLAY_SHADER,
  WEBGPU_KERNEL_SHADERS,
  WORKGROUP_SIZE,
} from './shaders';
import { BUFFER_USAGE, SHADER_STAGE, TEXTURE_USAGE } from './usage-flags';

/** Every grid is RGBA half float: WebGPU stores it in every implementation. */
const GRID_FORMAT: GPUTextureFormat = 'rgba16float';
/** Dynamic uniform offsets must be multiples of this (WebGPU's default limit). */
const UNIFORM_SLOT_BYTES = 256;
const FLOATS_PER_SLOT = UNIFORM_SLOT_BYTES / Float32Array.BYTES_PER_ELEMENT;
/** Slots for the passes of a step: 9 passes at most, with room to spare. */
const PASS_SLOTS = 32;
/** Two per splat (velocity, dye) and one per pass. */
const UNIFORM_SLOTS = 2 * MAX_SPLATS_PER_FRAME + PASS_SLOTS;

interface GpuGrid {
  readonly id: number;
  readonly texture: GPUTexture;
  readonly view: GPUTextureView;
  readonly size: GridSize;
}

/**
 * The frame's kernel uniforms in one buffer, a 256-byte slot each, bound
 * with dynamic offsets: every dispatch keeps its own values although the
 * buffer is written once, right before the frame is submitted.
 */
class UniformSlots {
  public readonly buffer: GPUBuffer;
  private readonly staging = new Float32Array(UNIFORM_SLOTS * FLOATS_PER_SLOT);
  private used = 0;
  private lastParams?: KernelParams;
  private lastOffset = 0;

  public constructor(private readonly device: GPUDevice) {
    this.buffer = device.createBuffer({
      size: UNIFORM_SLOTS * UNIFORM_SLOT_BYTES,
      usage: BUFFER_USAGE.UNIFORM | BUFFER_USAGE.COPY_DST,
    });
  }

  /** The byte offset of `params`' slot; repeated params share one. */
  public offsetOf(params: KernelParams): number {
    if (params === this.lastParams) {
      return this.lastOffset;
    }
    if (this.used === UNIFORM_SLOTS) {
      throw new Error(
        `More than ${UNIFORM_SLOTS} kernel uniforms in one frame`
      );
    }
    const base = this.used * FLOATS_PER_SLOT;
    this.staging.set(
      [
        ...params.texel,
        ...params.point,
        ...params.value,
        params.dt,
        params.aspect,
        params.radius,
        params.dissipation,
        params.amount,
      ],
      base
    );
    this.lastParams = params;
    this.lastOffset = this.used * UNIFORM_SLOT_BYTES;
    this.used++;
    return this.lastOffset;
  }

  /** Writes the frame's slots to the GPU and starts the next frame empty. */
  public upload(): void {
    if (this.used > 0) {
      this.device.queue.writeBuffer(
        this.buffer,
        0,
        this.staging,
        0,
        this.used * FLOATS_PER_SLOT
      );
    }
    this.used = 0;
    this.lastParams = undefined;
  }

  public destroy(): void {
    this.buffer.destroy();
  }
}

/**
 * The fluid on WebGPU: every kernel a compute shader writing a half-float
 * storage texture, the dye drawn onto the canvas by a render pass. A frame
 * is recorded into one command encoder and submitted by `flush`.
 */
class WebGpuBackend implements FluidBackend, KernelDevice<GpuGrid> {
  public readonly kind = 'webgpu' as const;
  private readonly graph = new KernelGraph<GpuGrid>(this);
  private readonly uniforms: UniformSlots;
  private readonly displayUniforms: GPUBuffer;
  private readonly displayValues = new Float32Array(
    DISPLAY_PARAMS_BYTES / Float32Array.BYTES_PER_ELEMENT
  );
  private readonly sampler: GPUSampler;
  /** Stands in for a kernel's unused second input. */
  private readonly emptyGrid: GpuGrid;
  private readonly bindGroups = new Map<string, GPUBindGroup>();
  private readonly displayBindGroups = new Map<number, GPUBindGroup>();
  private encoder?: GPUCommandEncoder;
  private computePass?: GPUComputePassEncoder;
  private nextGridId = 0;
  private destroyed = false;

  public constructor(
    private readonly device: GPUDevice,
    private readonly context: GPUCanvasContext,
    private readonly pipelines: ReadonlyMap<FluidKernel, GPUComputePipeline>,
    private readonly kernelLayout: GPUBindGroupLayout,
    private readonly displayPipeline: GPURenderPipeline
  ) {
    this.uniforms = new UniformSlots(device);
    this.displayUniforms = device.createBuffer({
      size: DISPLAY_PARAMS_BYTES,
      usage: BUFFER_USAGE.UNIFORM | BUFFER_USAGE.COPY_DST,
    });
    this.sampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    });
    this.emptyGrid = this.createGrid({ width: 1, height: 1 });
  }

  public resize(sizes: FluidSizes): void {
    this.graph.resize(sizes);
  }

  public splat(splat: Splat): void {
    this.graph.splat(splat);
  }

  public runPass(
    pass: FluidPass,
    iterations: number,
    context: PassContext
  ): void {
    this.graph.runPass(pass, iterations, context);
  }

  public render(config: FluidConfig): void {
    this.endComputePass();
    const background = parseHexColor(config.background) ?? [0, 0, 0];
    this.displayValues.set([
      ...background,
      1,
      ...this.graph.dyeTexel,
      config.brightness,
      config.shading ? 1 : 0,
    ]);
    this.device.queue.writeBuffer(this.displayUniforms, 0, this.displayValues);
    const pass = this.frameEncoder().beginRenderPass({
      colorAttachments: [
        {
          view: this.context.getCurrentTexture().createView(),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        },
      ],
    });
    pass.setPipeline(this.displayPipeline);
    pass.setBindGroup(0, this.displayBindGroup(this.graph.dye));
    pass.draw(3);
    pass.end();
  }

  public flush(): void {
    this.endComputePass();
    if (!this.encoder) {
      return;
    }
    this.uniforms.upload();
    this.device.queue.submit([this.encoder.finish()]);
    this.encoder = undefined;
  }

  public destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.computePass = undefined;
    this.encoder = undefined;
    this.graph.destroy();
    this.emptyGrid.texture.destroy();
    this.uniforms.destroy();
    this.displayUniforms.destroy();
    this.context.unconfigure();
    this.device.destroy();
  }

  public get isDestroyed(): boolean {
    return this.destroyed;
  }

  public createGrid(size: GridSize): GpuGrid {
    const texture = this.device.createTexture({
      size: [size.width, size.height],
      format: GRID_FORMAT,
      usage: TEXTURE_USAGE.TEXTURE_BINDING | TEXTURE_USAGE.STORAGE_BINDING,
    });
    return { id: this.nextGridId++, texture, view: texture.createView(), size };
  }

  public destroyGrid(grid: GpuGrid): void {
    grid.texture.destroy();
    // cached bind groups may hold the grid; the next frame builds them anew
    this.bindGroups.clear();
    this.displayBindGroups.clear();
  }

  public dispatch(
    kernel: FluidKernel,
    params: KernelParams,
    a: GpuGrid,
    b: GpuGrid | undefined,
    output: GpuGrid
  ): void {
    const pipeline = this.pipelines.get(kernel);
    if (!pipeline) {
      throw new Error(`No WebGPU pipeline for the kernel ${kernel}`);
    }
    const pass = this.frameComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, this.kernelBindGroup(a, b ?? this.emptyGrid, output), [
      this.uniforms.offsetOf(params),
    ]);
    pass.dispatchWorkgroups(
      Math.ceil(output.size.width / WORKGROUP_SIZE),
      Math.ceil(output.size.height / WORKGROUP_SIZE)
    );
  }

  private kernelBindGroup(
    a: GpuGrid,
    b: GpuGrid,
    output: GpuGrid
  ): GPUBindGroup {
    const key = `${a.id}:${b.id}:${output.id}`;
    let group = this.bindGroups.get(key);
    if (!group) {
      group = this.device.createBindGroup({
        layout: this.kernelLayout,
        entries: [
          {
            binding: 0,
            resource: {
              buffer: this.uniforms.buffer,
              size: KERNEL_PARAMS_BYTES,
            },
          },
          { binding: 1, resource: a.view },
          { binding: 2, resource: b.view },
          { binding: 3, resource: this.sampler },
          { binding: 4, resource: output.view },
        ],
      });
      this.bindGroups.set(key, group);
    }
    return group;
  }

  private displayBindGroup(dye: GpuGrid): GPUBindGroup {
    let group = this.displayBindGroups.get(dye.id);
    if (!group) {
      group = this.device.createBindGroup({
        layout: this.displayPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.displayUniforms } },
          { binding: 1, resource: dye.view },
          { binding: 2, resource: this.sampler },
        ],
      });
      this.displayBindGroups.set(dye.id, group);
    }
    return group;
  }

  private frameEncoder(): GPUCommandEncoder {
    this.encoder ??= this.device.createCommandEncoder();
    return this.encoder;
  }

  private frameComputePass(): GPUComputePassEncoder {
    this.computePass ??= this.frameEncoder().beginComputePass();
    return this.computePass;
  }

  private endComputePass(): void {
    this.computePass?.end();
    this.computePass = undefined;
  }
}

/**
 * Creates the WebGPU backend, or rejects where WebGPU, an adapter or a
 * shader is missing. The canvas' context is taken last, so after a
 * rejection the canvas can still give a WebGL2 context.
 */
export const createWebGpuBackend: FluidBackendFactory = async (
  canvas,
  onLost
) => {
  const gpu = globalThis.navigator?.gpu;
  if (!gpu) {
    throw new Error('WebGPU is not available');
  }
  const adapter = await gpu.requestAdapter({
    powerPreference: 'high-performance',
  });
  if (!adapter) {
    throw new Error('WebGPU has no adapter here');
  }
  const device = await adapter.requestDevice();
  try {
    device.pushErrorScope('validation');
    const kernelLayout = createKernelLayout(device);
    const pipelines = await createKernelPipelines(device, kernelLayout);
    const format = gpu.getPreferredCanvasFormat();
    const displayPipeline = await createDisplayPipeline(device, format);
    const error = await device.popErrorScope();
    if (error) {
      throw new Error(`WebGPU pipelines are invalid: ${error.message}`);
    }
    // TypeScript's DOM library has no getContext overload for 'webgpu'
    const context = canvas.getContext('webgpu') as GPUCanvasContext | null;
    if (!context) {
      throw new Error('The canvas gives no WebGPU context');
    }
    context.configure({ device, format, alphaMode: 'opaque' });
    const backend = new WebGpuBackend(
      device,
      context,
      pipelines,
      kernelLayout,
      displayPipeline
    );
    watchDevice(device, backend, onLost);
    return backend;
  } catch (error) {
    device.destroy();
    throw error;
  }
};

function watchDevice(
  device: GPUDevice,
  backend: WebGpuBackend,
  onLost: (error: Error) => void
): void {
  void device.lost.then((info) => {
    if (!backend.isDestroyed) {
      onLost(new Error(`The WebGPU device was lost: ${info.message}`));
    }
  });
  device.addEventListener('uncapturederror', (event) => {
    if (!backend.isDestroyed) {
      onLost(
        new Error(
          `WebGPU error: ${(event as GPUUncapturedErrorEvent).error.message}`
        )
      );
    }
  });
}

function createKernelLayout(device: GPUDevice): GPUBindGroupLayout {
  const compute = SHADER_STAGE.COMPUTE;
  return device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        visibility: compute,
        buffer: {
          type: 'uniform',
          hasDynamicOffset: true,
          minBindingSize: KERNEL_PARAMS_BYTES,
        },
      },
      { binding: 1, visibility: compute, texture: { sampleType: 'float' } },
      { binding: 2, visibility: compute, texture: { sampleType: 'float' } },
      { binding: 3, visibility: compute, sampler: { type: 'filtering' } },
      {
        binding: 4,
        visibility: compute,
        storageTexture: { access: 'write-only', format: GRID_FORMAT },
      },
    ],
  });
}

async function createKernelPipelines(
  device: GPUDevice,
  layout: GPUBindGroupLayout
): Promise<ReadonlyMap<FluidKernel, GPUComputePipeline>> {
  const pipelineLayout = device.createPipelineLayout({
    bindGroupLayouts: [layout],
  });
  const pipelines = await Promise.all(
    FLUID_KERNELS.map(async (kernel) => {
      const module = device.createShaderModule({
        label: kernel,
        code: WEBGPU_KERNEL_SHADERS[kernel],
      });
      const pipeline = await device.createComputePipelineAsync({
        label: kernel,
        layout: pipelineLayout,
        compute: { module, entryPoint: 'main' },
      });
      return [kernel, pipeline] as const;
    })
  );
  return new Map(pipelines);
}

function createDisplayPipeline(
  device: GPUDevice,
  format: GPUTextureFormat
): Promise<GPURenderPipeline> {
  const module = device.createShaderModule({
    label: 'display',
    code: WEBGPU_DISPLAY_SHADER,
  });
  return device.createRenderPipelineAsync({
    label: 'display',
    layout: 'auto',
    vertex: { module, entryPoint: 'vertexMain' },
    fragment: { module, entryPoint: 'fragmentMain', targets: [{ format }] },
    primitive: { topology: 'triangle-list' },
  });
}
