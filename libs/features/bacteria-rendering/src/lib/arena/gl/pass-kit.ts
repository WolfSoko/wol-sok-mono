import type { Rect } from '@wolsok/feat-shared-bacteria-engine';
import { type Program, type Quad, sharedQuad } from '../../gl/gl-utils';
import { clipBox, type PixelBox } from './canvas-box';
import type { ArenaSize } from './colony-box';

/** A target a pass draws the arena onto: what it shows, on how many pixels. */
export interface Viewport {
  /** The part of the arena shown, in cells. */
  readonly view: Rect;
  /** The target's size in pixels. */
  readonly width: number;
  readonly height: number;
}

/**
 * What the arena's render passes share: the context, the arena's size, the
 * quad they draw and the ways to ready it. It belongs to the context, so a
 * restored one gets a new kit, as it gets new passes. It holds no view: a
 * pass is handed the one it draws.
 */
export class PassKit {
  public readonly quad: Quad;

  public constructor(
    public readonly gl: WebGL2RenderingContext,
    public readonly arena: ArenaSize
  ) {
    this.quad = sharedQuad(gl);
  }

  /** Readies a pass to draw all of its target. */
  public useFullscreen(program: Program): void {
    this.gl.useProgram(program.program);
    this.gl.bindVertexArray(this.quad.vao);
  }

  /**
   * Readies a pass onto the frame's target to draw only its box: a quad of
   * the box, never a scissor, which some Android GPUs (Mali) got wrong on
   * the frame's target while it was kept from frame to frame - old frames
   * came back inside the scissored box (#3174).
   */
  public useBox(program: Program, box: PixelBox, viewport: Viewport): void {
    this.useFullscreen(program);
    const [x0, y0, x1, y1] = clipBox(box, viewport.width, viewport.height);
    this.gl.uniform4f(program.uniforms['uBox'], x0, y0, x1, y1);
  }

  /** Hands a pass the part of the arena its target shows. */
  public setView(program: Program, { x, y, width, height }: Rect): void {
    this.gl.uniform4f(program.uniforms['uView'], x, y, width, height);
  }

  /** Hands a pass the arena's size and the part of it its target shows. */
  public setArena(program: Program, view: Rect): void {
    this.setView(program, view);
    const { width, height } = this.arena;
    this.gl.uniform2f(program.uniforms['uArena'], width, height);
  }

  /**
   * The blending everything is drawn with but light and the copy of the
   * walls' layer onto the frame.
   */
  public useAlphaBlend(): void {
    const gl = this.gl;
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA
    );
  }
}
