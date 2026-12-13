import {
  FluidBackend,
  FluidBackendFactory,
  FluidSizes,
  PassContext,
} from '../backend';
import { parseHexColor } from '../color';
import { FluidConfig } from '../config';
import { GridSize } from '../grid';
import {
  FLUID_KERNELS,
  FluidKernel,
  GridChannels,
  KernelDevice,
  KernelGraph,
  KernelParams,
} from '../kernel-graph';
import { Splat } from '../splats';
import { FluidPass } from '../step-plan';
import {
  FULLSCREEN_VERTEX_SHADER,
  WEBGL2_DISPLAY_SHADER,
  WEBGL2_KERNEL_SHADERS,
} from './shaders';

const CONTEXT_ATTRIBUTES: WebGLContextAttributes = {
  alpha: false,
  depth: false,
  stencil: false,
  antialias: false,
  preserveDrawingBuffer: false,
};

/** A half-float grid: a texture and the framebuffer that renders into it. */
interface GlGrid {
  readonly texture: WebGLTexture;
  readonly framebuffer: WebGLFramebuffer;
  readonly size: GridSize;
}

interface TextureFormat {
  readonly internalFormat: number;
  readonly format: number;
}

/** A linked program and its active uniforms by name. */
class GlProgram {
  public readonly program: WebGLProgram;
  private readonly uniforms = new Map<string, WebGLUniformLocation>();

  public constructor(
    private readonly gl: WebGL2RenderingContext,
    vertexShader: WebGLShader,
    fragmentSource: string,
    name: string
  ) {
    const fragmentShader = compileShader(
      gl,
      gl.FRAGMENT_SHADER,
      fragmentSource,
      name
    );
    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    gl.deleteShader(fragmentShader);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`WebGL2 program ${name} does not link: ${log}`);
    }
    this.program = program;
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(program, i);
      const location = info && gl.getUniformLocation(program, info.name);
      if (info && location) {
        this.uniforms.set(info.name, location);
      }
    }
  }

  /** Sets a uniform the shader uses; one it optimised away is skipped. */
  public set(name: string, ...values: readonly number[]): void {
    const location = this.uniforms.get(name);
    if (!location) {
      return;
    }
    const gl = this.gl;
    switch (values.length) {
      case 1:
        gl.uniform1f(location, values[0]);
        return;
      case 2:
        gl.uniform2f(location, values[0], values[1]);
        return;
      case 3:
        gl.uniform3f(location, values[0], values[1], values[2]);
        return;
      default:
        gl.uniform4f(location, values[0], values[1], values[2], values[3]);
    }
  }

  /** Binds `texture` to the sampler `name` on texture unit `unit`. */
  public sampler(name: string, unit: number, texture: WebGLTexture): void {
    const location = this.uniforms.get(name);
    if (!location) {
      return;
    }
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(location, unit);
  }

  public destroy(): void {
    this.gl.deleteProgram(this.program);
  }
}

/**
 * The fluid on WebGL2: every kernel a fragment shader drawn into a
 * half-float texture, the dye drawn onto the canvas at the end.
 */
class WebGl2Backend implements FluidBackend, KernelDevice<GlGrid> {
  public readonly kind = 'webgl2' as const;
  private readonly graph = new KernelGraph<GlGrid>(this);
  private readonly kernels: ReadonlyMap<FluidKernel, GlProgram>;
  private readonly display: GlProgram;
  private readonly vertexArray: WebGLVertexArrayObject;
  private readonly formats: Readonly<Record<GridChannels, TextureFormat>>;
  private destroyed = false;

  public constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly gl: WebGL2RenderingContext,
    private readonly onLost: (error: Error) => void
  ) {
    this.formats = halfFloatFormats(gl);
    const vertexShader = compileShader(
      gl,
      gl.VERTEX_SHADER,
      FULLSCREEN_VERTEX_SHADER,
      'fullscreen'
    );
    this.kernels = new Map(
      FLUID_KERNELS.map((kernel) => [
        kernel,
        new GlProgram(gl, vertexShader, WEBGL2_KERNEL_SHADERS[kernel], kernel),
      ])
    );
    this.display = new GlProgram(
      gl,
      vertexShader,
      WEBGL2_DISPLAY_SHADER,
      'display'
    );
    gl.deleteShader(vertexShader);
    this.vertexArray = gl.createVertexArray();
    gl.bindVertexArray(this.vertexArray);
    gl.disable(gl.BLEND);
    canvas.addEventListener('webglcontextlost', this.onContextLost);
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
    const gl = this.gl;
    const background = parseHexColor(config.background) ?? [0, 0, 0];
    gl.useProgram(this.display.program);
    this.display.sampler('uDye', 0, this.graph.dye.texture);
    this.display.set('uDyeTexel', ...this.graph.dyeTexel);
    this.display.set('uBackground', ...background);
    this.display.set('uBrightness', config.brightness);
    this.display.set('uShading', config.shading ? 1 : 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  public flush(): void {
    // WebGL2 sends its commands on its own at the end of the frame
  }

  public destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.graph.destroy();
    for (const program of this.kernels.values()) {
      program.destroy();
    }
    this.display.destroy();
    this.gl.deleteVertexArray(this.vertexArray);
    // frees the GPU memory now, not when the page is collected
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  public createGrid(size: GridSize, channels: GridChannels): GlGrid {
    return createGrid(this.gl, size, this.formats[channels]);
  }

  public destroyGrid(grid: GlGrid): void {
    this.gl.deleteFramebuffer(grid.framebuffer);
    this.gl.deleteTexture(grid.texture);
  }

  public dispatch(
    kernel: FluidKernel,
    params: KernelParams,
    a: GlGrid,
    b: GlGrid | undefined,
    output: GlGrid
  ): void {
    const gl = this.gl;
    const program = this.kernels.get(kernel);
    if (!program) {
      throw new Error(`No WebGL2 program for the kernel ${kernel}`);
    }
    gl.useProgram(program.program);
    program.sampler('uA', 0, a.texture);
    program.sampler('uB', 1, (b ?? a).texture);
    program.set('uTexel', ...params.texel);
    program.set('uPoint', ...params.point);
    program.set('uValue', ...params.value);
    program.set('uDt', params.dt);
    program.set('uAspect', params.aspect);
    program.set('uRadius', params.radius);
    program.set('uDissipation', params.dissipation);
    program.set('uAmount', params.amount);
    gl.bindFramebuffer(gl.FRAMEBUFFER, output.framebuffer);
    gl.viewport(0, 0, output.size.width, output.size.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    if (!this.destroyed) {
      this.onLost(new Error('The WebGL2 context was lost'));
    }
  };
}

/** Creates the WebGL2 backend, or rejects where WebGL2 or float targets are missing. */
export const createWebGl2Backend: FluidBackendFactory = async (
  canvas,
  onLost
) => {
  const gl = canvas.getContext('webgl2', CONTEXT_ATTRIBUTES);
  if (!gl) {
    throw new Error('WebGL2 is not available');
  }
  return new WebGl2Backend(canvas, gl, onLost);
};

/**
 * The half-float formats per channel count that this GPU renders into. A
 * format it cannot render falls back to one with more channels.
 */
function halfFloatFormats(
  gl: WebGL2RenderingContext
): Record<GridChannels, TextureFormat> {
  const hasFloatTargets =
    gl.getExtension('EXT_color_buffer_float') !== null ||
    gl.getExtension('EXT_color_buffer_half_float') !== null;
  if (!hasFloatTargets) {
    throw new Error('WebGL2 cannot render into float textures here');
  }
  const rgba = { internalFormat: gl.RGBA16F, format: gl.RGBA };
  if (!canRenderInto(gl, rgba)) {
    throw new Error('WebGL2 cannot render into RGBA16F textures here');
  }
  const rg = { internalFormat: gl.RG16F, format: gl.RG };
  const red = { internalFormat: gl.R16F, format: gl.RED };
  const rgOrRgba = canRenderInto(gl, rg) ? rg : rgba;
  return {
    1: canRenderInto(gl, red) ? red : rgOrRgba,
    2: rgOrRgba,
    4: rgba,
  };
}

function canRenderInto(
  gl: WebGL2RenderingContext,
  format: TextureFormat
): boolean {
  const grid = createGrid(gl, { width: 4, height: 4 }, format);
  gl.bindFramebuffer(gl.FRAMEBUFFER, grid.framebuffer);
  const complete =
    gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(grid.framebuffer);
  gl.deleteTexture(grid.texture);
  return complete;
}

function createGrid(
  gl: WebGL2RenderingContext,
  size: GridSize,
  format: TextureFormat
): GlGrid {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  // half floats filter linearly in WebGL2 itself, no extension needed
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    format.internalFormat,
    size.width,
    size.height,
    0,
    format.format,
    gl.HALF_FLOAT,
    null
  );
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    texture,
    0
  );
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { texture, framebuffer, size };
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
  name: string
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error(`WebGL2 could not create the shader ${name}`);
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`WebGL2 shader ${name} does not compile: ${log}`);
  }
  return shader;
}
