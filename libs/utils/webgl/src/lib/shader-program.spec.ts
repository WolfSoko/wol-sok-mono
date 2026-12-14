import {
  ShaderCompileError,
  ShaderError,
  ShaderLinkError,
} from './shader-errors';
import {
  compileProgram,
  compileShader,
  type GlContext,
  linkProgram,
} from './shader-program';
import { fakeGl } from './testing/fake-gl.mock';

const VERTEX = 'void main() { gl_Position = vec4(0.0); }';
const FRAGMENT = 'void main() {}';

describe('compileShader', () => {
  it('returns the compiled shader', () => {
    const { gl, shaders, isDeleted } = fakeGl();

    const shader = compileShader(gl, gl.VERTEX_SHADER, VERTEX, 'quad');

    expect(shader).toBe(shaders[0]);
    expect(shaders[0]).toMatchObject({ source: VERTEX, compiled: true });
    expect(isDeleted(shader)).toBe(false);
  });

  it('deletes the shader and throws its log when it does not compile', () => {
    const { gl, shaders, isDeleted } = fakeGl({
      compile: { [FRAGMENT]: 'ERROR: 0:1: syntax error' },
    });

    const compile = () =>
      compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT, 'splat');

    expect(compile).toThrow(ShaderCompileError);
    expect(compile).toThrow(
      'WebGL fragment shader splat does not compile: ERROR: 0:1: syntax error'
    );
    expect(isDeleted(shaders[0])).toBe(true);
  });

  it('carries the log and the name on the error', () => {
    const { gl } = fakeGl({ compile: { [VERTEX]: 'bad' } });

    const error = catchError(() =>
      compileShader(gl, gl.VERTEX_SHADER, VERTEX, 'quad')
    );

    expect(error).toBeInstanceOf(ShaderError);
    expect(error).toMatchObject({
      name: 'ShaderCompileError',
      shaderName: 'quad',
      log: 'bad',
    });
  });

  it('throws when the context makes no shader, as a lost one does', () => {
    const { gl } = fakeGl({ noShader: true });

    expect(() => compileShader(gl, gl.VERTEX_SHADER, VERTEX)).toThrow(
      'WebGL could not create the vertex shader'
    );
  });
});

describe('linkProgram', () => {
  it('links the shaders and detaches them, leaving them to the caller', () => {
    const { gl, programs, detached, isDeleted } = fakeGl();
    const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX);
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT);

    const program = linkProgram(gl, vertex, fragment, 'display');

    expect(program).toBe(programs[0]);
    expect(programs[0].linked).toBe(true);
    expect(detached).toEqual([vertex, fragment]);
    expect(isDeleted(vertex)).toBe(false);
    expect(isDeleted(fragment)).toBe(false);
  });

  it('links one vertex shader into several programs', () => {
    const { gl, programs } = fakeGl();
    const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX);

    linkProgram(gl, vertex, compileShader(gl, gl.FRAGMENT_SHADER, 'a'));
    linkProgram(gl, vertex, compileShader(gl, gl.FRAGMENT_SHADER, 'b'));

    expect(programs.map((program) => program.linked)).toEqual([true, true]);
  });

  it('deletes the program, keeps the shaders and throws the log when it does not link', () => {
    const { gl, programs, isDeleted } = fakeGl({ link: 'varying mismatch' });
    const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX);
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT);

    const error = catchError(() =>
      linkProgram(gl, vertex, fragment, 'display')
    );

    expect(error).toBeInstanceOf(ShaderLinkError);
    expect(error).toBeInstanceOf(ShaderError);
    expect(error).toMatchObject({
      name: 'ShaderLinkError',
      programName: 'display',
      log: 'varying mismatch',
      message: 'WebGL program display does not link: varying mismatch',
    });
    expect(isDeleted(programs[0])).toBe(true);
    expect(isDeleted(vertex)).toBe(false);
    expect(isDeleted(fragment)).toBe(false);
  });
});

describe('compileProgram', () => {
  it('compiles and links the sources and deletes both shaders', () => {
    const { gl, shaders, programs, isDeleted } = fakeGl();

    const program = compileProgram(gl, VERTEX, FRAGMENT, 'arena');

    expect(program).toBe(programs[0]);
    expect(programs[0].linked).toBe(true);
    expect(shaders.map((shader) => shader.source)).toEqual([VERTEX, FRAGMENT]);
    expect(shaders.every(isDeleted)).toBe(true);
  });

  it('deletes the vertex shader when the fragment shader does not compile', () => {
    const { gl, shaders, programs, isDeleted } = fakeGl({
      compile: { [FRAGMENT]: 'bad' },
    });

    expect(() => compileProgram(gl, VERTEX, FRAGMENT, 'arena')).toThrow(
      'WebGL fragment shader arena does not compile: bad'
    );
    expect(shaders.every(isDeleted)).toBe(true);
    expect(programs).toEqual([]);
  });

  it('deletes the program and both shaders when it does not link', () => {
    const { gl, shaders, programs, isDeleted } = fakeGl({ link: 'bad' });

    expect(() => compileProgram(gl, VERTEX, FRAGMENT)).toThrow(ShaderLinkError);
    expect(shaders.every(isDeleted)).toBe(true);
    expect(isDeleted(programs[0])).toBe(true);
  });
});

describe('GlContext', () => {
  it('takes WebGL1 and WebGL2 contexts', () => {
    const contexts: GlContext[] = [
      {} as WebGLRenderingContext,
      {} as WebGL2RenderingContext,
    ];

    expect(contexts).toHaveLength(2);
  });
});

function catchError(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error('expected a throw');
}
