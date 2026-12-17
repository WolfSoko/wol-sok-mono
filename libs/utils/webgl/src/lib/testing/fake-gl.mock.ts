import type { GlContext } from '../shader-program';

/** What a fake context is told to fail at. */
export interface FakeGlFailures {
  /** Sources whose compile fails, with this info log. */
  compile?: Readonly<Record<string, string>>;
  /** Link fails with this program info log. */
  link?: string;
  /** `createShader` returns `null`, as on a lost context. */
  noShader?: boolean;
}

interface FakeShader {
  readonly type: number;
  source: string;
  compiled: boolean;
}

interface FakeProgram {
  readonly shaders: Set<FakeShader>;
  linked: boolean;
}

/**
 * Just enough of a WebGL context to compile and link with, recording which
 * objects were created, deleted, attached and detached.
 */
export function fakeGl(failures: FakeGlFailures = {}) {
  const deleted = new Set<object>();
  const shaders: FakeShader[] = [];
  const programs: FakeProgram[] = [];
  const detached: FakeShader[] = [];
  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    createShader: (type: number): FakeShader | null => {
      if (failures.noShader) {
        return null;
      }
      const shader = { type, source: '', compiled: false };
      shaders.push(shader);
      return shader;
    },
    shaderSource: (shader: FakeShader, source: string) => {
      shader.source = source;
    },
    compileShader: (shader: FakeShader) => {
      shader.compiled = failures.compile?.[shader.source] === undefined;
    },
    getShaderParameter: (shader: FakeShader) => shader.compiled,
    getShaderInfoLog: (shader: FakeShader) =>
      failures.compile?.[shader.source] ?? '',
    deleteShader: (shader: FakeShader) => deleted.add(shader),
    createProgram: (): FakeProgram => {
      const program = { shaders: new Set<FakeShader>(), linked: false };
      programs.push(program);
      return program;
    },
    attachShader: (program: FakeProgram, shader: FakeShader) =>
      program.shaders.add(shader),
    detachShader: (program: FakeProgram, shader: FakeShader) => {
      program.shaders.delete(shader);
      detached.push(shader);
    },
    linkProgram: (program: FakeProgram) => {
      program.linked = failures.link === undefined;
    },
    getProgramParameter: (program: FakeProgram) => program.linked,
    getProgramInfoLog: () => failures.link ?? '',
    deleteProgram: (program: FakeProgram) => deleted.add(program),
  };
  return {
    gl: gl as unknown as GlContext,
    shaders,
    programs,
    detached,
    isDeleted: (object: unknown) => deleted.has(object as object),
  };
}
