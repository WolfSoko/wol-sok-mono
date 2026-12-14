import { ShaderCompileError, ShaderLinkError } from './shader-errors';

/** A WebGL1 or WebGL2 context: compiling and linking work the same on both. */
export type GlContext = WebGLRenderingContext | WebGL2RenderingContext;

/**
 * Compiles a shader.
 *
 * @param name names the shader in the error, say the pass it belongs to
 * @throws ShaderCompileError with the driver's log when it does not compile
 *   (the shader is deleted then) or the context makes none (a lost context)
 */
export function compileShader(
  gl: GlContext,
  type: number,
  source: string,
  name?: string
): WebGLShader {
  const label = shaderLabel(gl, type, name);
  const shader = gl.createShader(type);
  if (!shader) {
    throw new ShaderCompileError(
      `WebGL could not create the ${label}`,
      '',
      name
    );
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? '';
    gl.deleteShader(shader);
    throw new ShaderCompileError(
      `WebGL ${label} does not compile: ${log}`,
      log,
      name
    );
  }
  return shader;
}

/**
 * Links two compiled shaders into a program and detaches them again. The
 * shaders stay the caller's, so one vertex shader can serve several programs.
 *
 * @throws ShaderLinkError with the driver's log when it does not link (the
 *   program is deleted then)
 */
export function linkProgram(
  gl: GlContext,
  vertexShader: WebGLShader,
  fragmentShader: WebGLShader,
  name?: string
): WebGLProgram {
  const program = gl.createProgram();
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) ?? '';
    gl.deleteProgram(program);
    throw new ShaderLinkError(
      `WebGL ${programLabel(name)} does not link: ${log}`,
      log,
      name
    );
  }
  gl.detachShader(program, vertexShader);
  gl.detachShader(program, fragmentShader);
  return program;
}

/**
 * Compiles both sources and links them into a program, deleting the shaders
 * whether it succeeds or not.
 *
 * @throws ShaderCompileError or ShaderLinkError as `compileShader` and
 *   `linkProgram` do
 */
export function compileProgram(
  gl: GlContext,
  vertexSource: string,
  fragmentSource: string,
  name?: string
): WebGLProgram {
  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vertexSource, name);
  try {
    const fragmentShader = compileShader(
      gl,
      gl.FRAGMENT_SHADER,
      fragmentSource,
      name
    );
    try {
      return linkProgram(gl, vertexShader, fragmentShader, name);
    } finally {
      gl.deleteShader(fragmentShader);
    }
  } finally {
    gl.deleteShader(vertexShader);
  }
}

function shaderLabel(gl: GlContext, type: number, name?: string): string {
  const stage = type === gl.VERTEX_SHADER ? 'vertex' : 'fragment';
  return name ? `${stage} shader ${name}` : `${stage} shader`;
}

function programLabel(name?: string): string {
  return name ? `program ${name}` : 'program';
}
