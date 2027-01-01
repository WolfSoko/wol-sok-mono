import { NodeWidth, SIDE_IDS, SideId } from '../builders';
import { HIT_BYTES, HitImage } from '../hits';
import { layerCode } from '../layers';
import {
  BOUNCES_FLOAT,
  LIGHT_FLOATS,
  SUM_FLOATS,
  surfaceFloats,
} from '../light/light';
import { LitImage } from '../light/lit-image';
import {
  FrameRequest,
  FrameSize,
  LightRequest,
  LitPass,
  nextTile,
  NoRoomError,
  PartSize,
  SceneRenderer,
  Tile,
  TracedFrame,
} from '../renderer';
import { Mesh } from '../scene/mesh-builder';
import { Look } from '../shade';
import { BvhTree } from '../wasm/tinybvh';
import { LIGHT_FRAME_BYTES, lightShader, PATH_BYTES } from './light-shader';
import {
  DRAW_SHADER,
  FRAME_BYTES,
  traceShader,
  WORKGROUP_SIZE,
} from './shaders';
import { BUFFER_USAGE, MAP_READ_MODE } from './usage-flags';

/**
 * The first part of a tree's first frame, small enough for the slowest tree
 * on a weak GPU: a submission that runs for seconds would freeze the screen.
 * Later parts and frames go on from what this one took.
 */
const FIRST_PART_PIXELS = 8_192;
/**
 * Smaller parts gain nothing: a few slow rays take as long as many, and the
 * GPU's width lies idle. Measured with the slowest tree at 1 million
 * triangles on SwiftShader: with 64 pixels a frame took 89 s instead of 16.
 */
const SMALLEST_PART_PIXELS = 2_048;
/** The paths of a part wait in a buffer between two bounces: 16 MB. */
const LARGEST_LIGHT_PART_PIXELS = 262_144;
const TIMESTAMP_BYTES = 16;
const NANOSECONDS_PER_MS = 1e6;

interface Target extends FrameSize {
  readonly hits: GPUBuffer;
}

/** Passes of the full light, added up: a `LitImage` on the GPU. */
interface LitTarget extends FrameSize {
  readonly sums: GPUBuffer;
  /** the GPU's time for all samples so far, 0 without a clock */
  traceMs: number;
}

/** One tree on the GPU and what was traced through it. */
interface GpuSide {
  readonly pipeline: GPUComputePipeline;
  readonly nodes: GPUBuffer;
  readonly slots: GPUBuffer;
  readonly drawFrame: GPUBuffer;
  readonly width: NodeWidth;
  readonly part: PartSize;
  readonly lightPart: PartSize;
  labels: GPUBuffer;
  target: Target | null;
  lit: LitTarget | null;
  camera: Float32Array<ArrayBuffer> | null;
}

/** Traces in a compute shader and draws the hits in a render pass. */
export class WebGpuRenderer implements SceneRenderer {
  public readonly kind = 'webgpu';
  /** 1920 × 1080 */
  public readonly pixelBudget = 2_073_600;

  private readonly traceFrame: GPUBuffer;
  private readonly tracePipelines = new Map<NodeWidth, GPUComputePipeline>();
  private readonly drawPipeline: GPURenderPipeline;
  private readonly timer: GpuTimer | null;
  private readonly lightFrame: GPUBuffer;
  private readonly lightPipelines = new Map<NodeWidth, GPUComputePipeline>();
  private paths: GPUBuffer | null = null;
  private surfaces: GPUBuffer | null = null;
  private vertices: GPUBuffer | null = null;
  private attributes: GPUBuffer | null = null;
  private readonly sides: Record<SideId, GpuSide | null> = { a: null, b: null };
  private destroyed = false;

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly context: GPUCanvasContext,
    private readonly device: GPUDevice,
    format: GPUTextureFormat
  ) {
    this.traceFrame = this.uniform();
    this.lightFrame = this.uniform(LIGHT_FRAME_BYTES);
    const module = device.createShaderModule({ code: DRAW_SHADER });
    this.drawPipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'cover' },
      fragment: { module, entryPoint: 'draw', targets: [{ format }] },
    });
    this.timer = device.features.has('timestamp-query')
      ? new GpuTimer(device)
      : null;
    context.configure({ device, format, alphaMode: 'opaque' });
  }

  /** Rejects where the browser or the device has no WebGPU. */
  public static async create(
    canvas: HTMLCanvasElement,
    onLost: (error: Error) => void
  ): Promise<WebGpuRenderer> {
    const { gpu } = navigator as { gpu?: GPU };
    const adapter = await gpu?.requestAdapter({
      powerPreference: 'high-performance',
    });
    if (!gpu || !adapter) {
      throw new Error('This browser offers no WebGPU.');
    }
    const { maxBufferSize, maxStorageBufferBindingSize } = adapter.limits;
    const device = await adapter.requestDevice({
      requiredFeatures: adapter.features.has('timestamp-query')
        ? ['timestamp-query']
        : [],
      requiredLimits: { maxBufferSize, maxStorageBufferBindingSize },
    });
    const context = canvas.getContext('webgpu') as GPUCanvasContext | null;
    if (!context) {
      device.destroy();
      throw new Error('This browser draws no WebGPU canvas.');
    }
    // a shader that does not compile shows up here, not as a black canvas
    device.pushErrorScope('validation');
    const renderer = new WebGpuRenderer(
      canvas,
      context,
      device,
      gpu.getPreferredCanvasFormat()
    );
    const problem = await device.popErrorScope();
    if (problem) {
      renderer.destroy();
      throw new Error(problem.message);
    }
    void device.lost.then(({ message }) => {
      if (!renderer.destroyed) {
        onLost(new Error(message || 'The GPU stopped working.'));
      }
    });
    device.addEventListener('uncapturederror', (event) =>
      onLost(new Error((event as GPUUncapturedErrorEvent).error.message))
    );
    return renderer;
  }

  public setMesh(mesh: Mesh): void {
    this.vertices?.destroy();
    this.attributes?.destroy();
    SIDE_IDS.forEach((side) => this.clearSide(side));
    this.vertices = this.upload(mesh.vertices);
    this.attributes = this.upload(mesh.attributes);
  }

  public async setTree(side: SideId, tree: BvhTree): Promise<void> {
    this.clearSide(side);
    const pipeline = await this.pipelineFor(tree.width);
    this.sides[side] = await this.withRoom(() => ({
      pipeline,
      width: tree.width,
      nodes: this.upload(tree.nodes),
      slots: this.upload(tree.slots),
      drawFrame: this.uniform(),
      part: new PartSize(FIRST_PART_PIXELS),
      lightPart: new PartSize(FIRST_PART_PIXELS),
      labels: this.upload(new Uint32Array(1)),
      target: null,
      lit: null,
      camera: null,
    }));
  }

  public clearSide(side: SideId): void {
    const shown = this.sides[side];
    this.sides[side] = null;
    if (shown) {
      const { nodes, slots, labels, drawFrame, target, lit } = shown;
      [nodes, slots, labels, drawFrame].forEach((buffer) => buffer.destroy());
      target?.hits.destroy();
      lit?.sums.destroy();
    }
  }

  public async setLabels(
    side: SideId,
    labels: Uint32Array<ArrayBuffer>
  ): Promise<void> {
    const shown = this.sides[side];
    if (shown) {
      const buffer = await this.withRoom(() => this.upload(labels));
      shown.labels.destroy();
      shown.labels = buffer;
    }
  }

  public async trace(
    side: SideId,
    request: FrameRequest
  ): Promise<TracedFrame | null> {
    const { vertices } = this;
    const shown = this.sides[side];
    if (!shown || !vertices) {
      throw new Error('There is no tree to trace.');
    }
    const target = await this.targetFor(shown, request);
    shown.camera = request.camera;
    const bindings = this.bind(shown.pipeline, [
      this.traceFrame,
      shown.nodes,
      shown.slots,
      vertices,
      target.hits,
    ]);
    const { part } = shown;
    let traceMs = 0;
    const next = (last: Tile | null) =>
      nextTile(
        target,
        last,
        Math.max(SMALLEST_PART_PIXELS, part.amount),
        WORKGROUP_SIZE
      );
    for (let tile = next(null); tile; tile = next(tile)) {
      const start = performance.now();
      const gpuMs = await this.traceTile(
        shown.pipeline,
        bindings,
        request.camera,
        target,
        tile
      );
      if (this.destroyed || request.cancelled()) {
        return null;
      }
      part.adjust(tile.width * tile.height, performance.now() - start);
      traceMs += gpuMs ?? 0;
      request.progress();
    }
    const image = request.readBack ? await this.readHits(target) : null;
    return this.destroyed || request.cancelled()
      ? null
      : { image, traceMs: this.timer ? traceMs : null };
  }

  public async light(
    side: SideId,
    request: LightRequest
  ): Promise<LitPass | null> {
    const shown = this.sides[side];
    if (!shown) {
      throw new Error('There is no tree to light.');
    }
    const lit =
      (request.first ? null : shown.lit) ?? (await this.newLitTarget(request));
    let complete = false;
    try {
      complete = await this.lightPass(shown, lit, request);
    } finally {
      if (!complete && lit !== shown.lit) {
        lit.sums.destroy();
      }
    }
    if (!complete) {
      return null;
    }
    if (lit !== shown.lit) {
      shown.lit?.sums.destroy();
      shown.lit = lit;
    }
    if (!request.readBack) {
      return { stats: null };
    }
    const sums = new Float32Array(await this.readBuffer(lit.sums));
    const image = new LitImage(lit.width, lit.height, sums);
    image.traceMs = this.timer ? lit.traceMs : null;
    return this.destroyed ? null : { stats: image.stats() };
  }

  public draw(look: Look, divider: number | null): void {
    if (!this.sides.a?.target) {
      return;
    }
    this.fitCanvas();
    const { width, height } = this.canvas;
    const edge = divider === null ? width : Math.round(divider * width);
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: this.context.getCurrentTexture().createView(),
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    pass.setPipeline(this.drawPipeline);
    if (edge > 0) {
      pass.setScissorRect(0, 0, edge, height);
      this.drawSide(pass, this.sides.a, look);
    }
    if (this.sides.b && edge < width) {
      pass.setScissorRect(edge, 0, width - edge, height);
      this.drawSide(pass, this.sides.b, look);
    }
    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }

  public destroy(): void {
    this.destroyed = true;
    // frees every buffer of the device
    this.device.destroy();
  }

  private drawSide(
    pass: GPURenderPassEncoder,
    { slots, labels, drawFrame, target, lit, camera }: GpuSide,
    look: Look
  ): void {
    const { vertices, attributes } = this;
    if (!target || !camera || !vertices || !attributes) {
      return;
    }
    const shownLit = look.full ? lit : null;
    const first = { x: 0, y: 0 };
    this.writeFrame(drawFrame, camera, target, first, look, shownLit);
    pass.setBindGroup(
      0,
      this.bind(this.drawPipeline, [
        drawFrame,
        slots,
        vertices,
        attributes,
        labels,
        target.hits,
        // without full light the shader does not look at it
        shownLit?.sums ?? labels,
      ])
    );
    pass.draw(3);
  }

  /**
   * One sample for every pixel, one bounce of one part per submission: so none
   * takes longer however many bounces there are. False when it was cancelled.
   */
  private async lightPass(
    shown: GpuSide,
    lit: LitTarget,
    { camera, light, cancelled }: LightRequest
  ): Promise<boolean> {
    const pipeline = await this.lightPipelineFor(shown.width);
    const { vertices, attributes } = this;
    if (!vertices || !attributes) {
      throw new Error('There is no scene to light.');
    }
    const [paths, surfaces] = await this.lightBuffers();
    const bindings = this.bind(pipeline, [
      this.lightFrame,
      shown.nodes,
      shown.slots,
      vertices,
      attributes,
      surfaces,
      paths,
      lit.sums,
    ]);
    const { lightPart } = shown;
    const bounces = light[BOUNCES_FLOAT];
    const next = (last: Tile | null) =>
      nextTile(
        lit,
        last,
        Math.min(
          LARGEST_LIGHT_PART_PIXELS,
          Math.max(SMALLEST_PART_PIXELS, lightPart.amount)
        ),
        WORKGROUP_SIZE
      );
    for (let tile = next(null); tile; tile = next(tile)) {
      let slowest = 0;
      for (let bounce = 0; bounce <= bounces; bounce++) {
        if (this.destroyed || cancelled()) {
          return false;
        }
        const start = performance.now();
        this.writeLightFrame(camera, light, lit, tile, bounce);
        lit.traceMs += (await this.dispatch(pipeline, bindings, tile)) ?? 0;
        slowest = Math.max(slowest, performance.now() - start);
      }
      lightPart.adjust(tile.width * tile.height, slowest);
    }
    return !this.destroyed && !cancelled();
  }

  private writeLightFrame(
    camera: Float32Array,
    light: Float32Array,
    size: FrameSize,
    tile: Tile,
    bounce: number
  ): void {
    const floats = new Float32Array(LIGHT_FRAME_BYTES / 4);
    const words = new Uint32Array(floats.buffer);
    // without the camera's own light: the full one brings its sun
    for (let vector = 0; vector < 4; vector++) {
      floats.set(camera.subarray(vector * 3, vector * 3 + 3), vector * 4);
    }
    words[3] = size.width;
    words[7] = size.height;
    words[11] = tile.y;
    words[15] = tile.x;
    floats.set(light, 16);
    words[16 + LIGHT_FLOATS] = bounce;
    words[17 + LIGHT_FLOATS] = tile.width;
    this.device.queue.writeBuffer(this.lightFrame, 0, floats);
  }

  /** What only the full light needs, made when it is first asked for. */
  private async lightBuffers(): Promise<readonly [GPUBuffer, GPUBuffer]> {
    this.paths ??= await this.withRoom(() =>
      this.device.createBuffer({
        size: LARGEST_LIGHT_PART_PIXELS * PATH_BYTES,
        usage: BUFFER_USAGE.STORAGE,
      })
    );
    if (!this.surfaces) {
      const floats = surfaceFloats();
      this.surfaces = this.uniform(floats.byteLength);
      this.device.queue.writeBuffer(this.surfaces, 0, floats);
    }
    return [this.paths, this.surfaces];
  }

  private async newLitTarget({ width, height }: FrameSize): Promise<LitTarget> {
    const sums = await this.withRoom(() =>
      this.device.createBuffer({
        size: width * height * SUM_FLOATS * 4,
        usage: BUFFER_USAGE.STORAGE | BUFFER_USAGE.COPY_SRC,
      })
    );
    return { width, height, sums, traceMs: 0 };
  }

  /**
   * Creates buffers, or rejects with `NoRoomError`. Filling a buffer that
   * found no memory is a validation error of its own, so both are caught here,
   * before they reach the device's listener as a lost GPU.
   */
  private async withRoom<T>(create: () => T): Promise<T> {
    const { device } = this;
    device.pushErrorScope('validation');
    device.pushErrorScope('out-of-memory');
    let problems: Promise<(GPUError | null)[]>;
    let created: T;
    try {
      created = create();
    } finally {
      // the inner scope first
      problems = Promise.all([device.popErrorScope(), device.popErrorScope()]);
    }
    const [memory, validation] = await problems;
    if (memory) {
      throw new NoRoomError('The GPU has no memory left.');
    }
    if (validation) {
      throw new Error(validation.message);
    }
    return created;
  }

  /** The walk of that layout; compiled when a tree first needs it. */
  private pipelineFor(width: NodeWidth): Promise<GPUComputePipeline> {
    return this.compiled(this.tracePipelines, width, traceShader, 'trace');
  }

  private lightPipelineFor(width: NodeWidth): Promise<GPUComputePipeline> {
    return this.compiled(this.lightPipelines, width, lightShader, 'bounce');
  }

  private async compiled(
    pipelines: Map<NodeWidth, GPUComputePipeline>,
    width: NodeWidth,
    shader: (width: NodeWidth) => string,
    entryPoint: string
  ): Promise<GPUComputePipeline> {
    const known = pipelines.get(width);
    if (known) {
      return known;
    }
    const { device } = this;
    const pipeline = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ code: shader(width) }),
        entryPoint,
      },
    });
    pipelines.set(width, pipeline);
    return pipeline;
  }

  private uniform(size = FRAME_BYTES): GPUBuffer {
    return this.device.createBuffer({
      size,
      usage: BUFFER_USAGE.UNIFORM | BUFFER_USAGE.COPY_DST,
    });
  }

  private async traceTile(
    pipeline: GPUComputePipeline,
    bindings: GPUBindGroup,
    camera: Float32Array,
    target: Target,
    tile: Tile
  ): Promise<number | null> {
    this.writeFrame(this.traceFrame, camera, target, tile);
    return this.dispatch(pipeline, bindings, tile);
  }

  /** Runs a shader over a part and waits; gives the GPU's time if it can. */
  private async dispatch(
    pipeline: GPUComputePipeline,
    bindings: GPUBindGroup,
    tile: Tile
  ): Promise<number | null> {
    const { device, timer } = this;
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass(
      timer ? { timestampWrites: timer.writes } : {}
    );
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindings);
    pass.dispatchWorkgroups(
      Math.ceil(tile.width / WORKGROUP_SIZE),
      Math.ceil(tile.height / WORKGROUP_SIZE)
    );
    pass.end();
    timer?.resolve(encoder);
    device.queue.submit([encoder.finish()]);
    if (timer) {
      return timer.read();
    }
    await device.queue.onSubmittedWorkDone();
    return null;
  }

  private writeFrame(
    buffer: GPUBuffer,
    camera: Float32Array,
    size: FrameSize,
    first: { readonly x: number; readonly y: number },
    look?: Look,
    lit?: LitTarget | null
  ): void {
    const floats = new Float32Array(FRAME_BYTES / 4);
    const words = new Uint32Array(floats.buffer);
    for (let vector = 0; vector < camera.length / 3; vector++) {
      floats.set(camera.subarray(vector * 3, vector * 3 + 3), vector * 4);
    }
    words[3] = size.width;
    words[7] = size.height;
    words[11] = first.y;
    words[24] = first.x;
    words[15] = layerCode(look?.layer ?? 'final');
    floats[19] = look?.blend ?? 0;
    floats[20] = look?.maxSteps ?? 1;
    floats[21] = look?.maxTests ?? 1;
    floats[22] = size.width / this.canvas.width;
    floats[23] = size.height / this.canvas.height;
    words[25] = lit?.width ?? 0;
    words[26] = lit?.height ?? 0;
    floats[27] = look?.maxAllSteps ?? 1;
    floats[28] = (lit?.width ?? 0) / this.canvas.width;
    floats[29] = (lit?.height ?? 0) / this.canvas.height;
    this.device.queue.writeBuffer(buffer, 0, floats);
  }

  private async targetFor(
    side: GpuSide,
    { width, height }: FrameSize
  ): Promise<Target> {
    const { target } = side;
    if (target?.width === width && target.height === height) {
      return target;
    }
    target?.hits.destroy();
    side.target = null;
    const hits = await this.withRoom(() =>
      this.device.createBuffer({
        size: width * height * HIT_BYTES,
        usage:
          BUFFER_USAGE.STORAGE | BUFFER_USAGE.COPY_SRC | BUFFER_USAGE.COPY_DST,
      })
    );
    side.target = { width, height, hits };
    return side.target;
  }

  private async readHits({ hits, width, height }: Target): Promise<HitImage> {
    const words = new Uint32Array(await this.readBuffer(hits));
    return new HitImage(width, height, words);
  }

  private async readBuffer(buffer: GPUBuffer): Promise<ArrayBuffer> {
    const copy = this.device.createBuffer({
      size: buffer.size,
      usage: BUFFER_USAGE.MAP_READ | BUFFER_USAGE.COPY_DST,
    });
    const encoder = this.device.createCommandEncoder();
    encoder.copyBufferToBuffer(buffer, 0, copy, 0, buffer.size);
    this.device.queue.submit([encoder.finish()]);
    await copy.mapAsync(MAP_READ_MODE);
    const bytes = copy.getMappedRange().slice(0);
    copy.destroy();
    return bytes;
  }

  private fitCanvas(): void {
    const ratio = globalThis.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  private upload(
    data: Uint32Array<ArrayBuffer> | Float32Array<ArrayBuffer>
  ): GPUBuffer {
    const limit = this.device.limits.maxStorageBufferBindingSize;
    if (data.byteLength > limit) {
      throw new NoRoomError('This tree is too large for the GPU.');
    }
    const buffer = this.device.createBuffer({
      size: data.byteLength,
      usage: BUFFER_USAGE.STORAGE | BUFFER_USAGE.COPY_DST,
    });
    this.device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  }

  private bind(
    pipeline: GPUComputePipeline | GPURenderPipeline,
    buffers: readonly GPUBuffer[]
  ): GPUBindGroup {
    return this.device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: buffers.map((buffer, binding) => ({
        binding,
        resource: { buffer },
      })),
    });
  }
}

/** Measures one compute pass at a time with the GPU's own clock. */
class GpuTimer {
  public readonly writes: GPUComputePassTimestampWrites;
  private readonly resolved: GPUBuffer;
  private readonly result: GPUBuffer;

  public constructor(device: GPUDevice) {
    this.writes = {
      querySet: device.createQuerySet({ type: 'timestamp', count: 2 }),
      beginningOfPassWriteIndex: 0,
      endOfPassWriteIndex: 1,
    };
    this.resolved = device.createBuffer({
      size: TIMESTAMP_BYTES,
      usage: BUFFER_USAGE.QUERY_RESOLVE | BUFFER_USAGE.COPY_SRC,
    });
    this.result = device.createBuffer({
      size: TIMESTAMP_BYTES,
      usage: BUFFER_USAGE.MAP_READ | BUFFER_USAGE.COPY_DST,
    });
  }

  public resolve(encoder: GPUCommandEncoder): void {
    encoder.resolveQuerySet(this.writes.querySet, 0, 2, this.resolved, 0);
    encoder.copyBufferToBuffer(
      this.resolved,
      0,
      this.result,
      0,
      TIMESTAMP_BYTES
    );
  }

  /** Waits for the pass and returns its milliseconds. */
  public async read(): Promise<number> {
    await this.result.mapAsync(MAP_READ_MODE);
    const [start, end] = new BigUint64Array(this.result.getMappedRange());
    this.result.unmap();
    return Number(end - start) / NANOSECONDS_PER_MS;
  }
}
