import { ShaderCompileError } from '@wolsok/utils-webgl';
import { createProgram, sharedQuad, useExactOutput } from './gl-utils';
import { fakeGl, glConstant } from './testing/fake-gl';

/** Just enough of a context to make a quad in, and to lose it. */
function fakeContext() {
  const live = new Set<object>();
  const gl = {
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    FLOAT: 0x1406,
    createBuffer: jest.fn(() => ({})),
    bindBuffer: jest.fn(),
    bufferData: jest.fn(),
    createVertexArray: jest.fn(() => {
      const vao = {};
      live.add(vao);
      return vao;
    }),
    bindVertexArray: jest.fn(),
    enableVertexAttribArray: jest.fn(),
    vertexAttribPointer: jest.fn(),
    // The objects of a lost context are gone, restored or not.
    isVertexArray: (vao: object) => live.has(vao),
    deleteVertexArray: jest.fn(),
    deleteBuffer: jest.fn(),
  };
  return {
    gl: gl as unknown as WebGL2RenderingContext,
    fake: gl,
    lose: () => live.clear(),
  };
}

describe('sharedQuad', () => {
  it('makes one quad per context, for everything drawing in it', () => {
    const { gl, fake } = fakeContext();

    const first = sharedQuad(gl);
    const second = sharedQuad(gl);

    expect(second).toBe(first);
    expect(fake.createVertexArray).toHaveBeenCalledTimes(1);
    expect(fake.createBuffer).toHaveBeenCalledTimes(1);
  });

  it('gives each context a quad of its own', () => {
    const one = fakeContext();
    const other = fakeContext();

    expect(sharedQuad(one.gl)).not.toBe(sharedQuad(other.gl));
  });

  it('makes a new quad once the context was lost and restored', () => {
    const { gl, lose } = fakeContext();
    const before = sharedQuad(gl);

    lose();

    expect(sharedQuad(gl)).not.toBe(before);
  });

  it('never deletes the quad it hands out', () => {
    const { gl, fake } = fakeContext();

    sharedQuad(gl);
    sharedQuad(gl);

    expect(fake.deleteVertexArray).not.toHaveBeenCalled();
    expect(fake.deleteBuffer).not.toHaveBeenCalled();
  });
});

describe('useExactOutput', () => {
  it('switches dithering off, so a target holds exactly what was drawn', () => {
    const fake = fakeGl();

    useExactOutput(fake.gl);

    expect(fake.callsOf('disable', glConstant('DITHER'))).toBe(1);
  });
});

/** Just enough of a context to compile, link and look up uniforms in. */
function programContext(compiles = true) {
  const program = {};
  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    createShader: jest.fn(() => ({})),
    shaderSource: jest.fn(),
    compileShader: jest.fn(),
    getShaderParameter: jest.fn(() => compiles),
    getShaderInfoLog: jest.fn(() => 'syntax error'),
    deleteShader: jest.fn(),
    createProgram: jest.fn(() => program),
    attachShader: jest.fn(),
    detachShader: jest.fn(),
    linkProgram: jest.fn(),
    getProgramParameter: jest.fn(() => true),
    getUniformLocation: jest.fn((_: object, name: string) =>
      name === 'unused' ? null : { name }
    ),
  };
  return { gl: gl as unknown as WebGL2RenderingContext, fake: gl, program };
}

describe('createProgram', () => {
  it('links the program and looks up the uniforms it was asked for', () => {
    const { gl, fake, program } = programContext();

    const result = createProgram(gl, 'vertex', 'fragment', [
      'u_size',
      'unused',
    ]);

    expect(result).toEqual({
      program,
      uniforms: { u_size: { name: 'u_size' }, unused: null },
    });
    expect(fake.deleteShader).toHaveBeenCalledTimes(2);
  });

  it('throws the driver log when a shader does not compile', () => {
    const { gl } = programContext(false);

    const create = () => createProgram(gl, 'vertex', 'fragment', []);

    expect(create).toThrow(ShaderCompileError);
    expect(create).toThrow('does not compile: syntax error');
  });
});
