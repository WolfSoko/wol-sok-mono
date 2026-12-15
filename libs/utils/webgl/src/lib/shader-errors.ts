/** A shader that did not compile or a program that did not link. */
export abstract class ShaderError extends Error {
  protected constructor(
    message: string,
    /** The driver's info log; empty where there is none. */
    public readonly log: string
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** A shader that did not compile, or that the context could not create. */
export class ShaderCompileError extends ShaderError {
  public constructor(
    message: string,
    log: string,
    public readonly shaderName: string | undefined
  ) {
    super(message, log);
  }
}

/** A program whose shaders compiled but did not link. */
export class ShaderLinkError extends ShaderError {
  public constructor(
    message: string,
    log: string,
    public readonly programName: string | undefined
  ) {
    super(message, log);
  }
}
