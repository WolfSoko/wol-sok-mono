import {
  clearToBlack,
  createBlackTarget,
  createTarget,
  deleteTarget,
  type Target,
} from '../../gl/gl-utils';
import type { PixelSize } from './pass-kit';

/**
 * The two targets the frames are built in, turn by turn: each frame is laid
 * over the last one, read as a texture, and writes every pixel of the other
 * target. So no frame is drawn over what a target kept, stale parts of
 * which some phones' GPUs brought back after power saving (#3231).
 *
 * They are as big as the canvas, or smaller on a device too slow for every
 * pixel, and sampled smoothly for the copy that scales them up.
 */
export class FrameTargets {
  /** The last frame built - the next one is laid over it, for the trail. */
  private lastTarget: Target;
  /** What the next frame is built in. Never cleared: a frame writes all of it. */
  private nextTarget: Target;
  /** True while there is no last frame yet to leave a trail. */
  private isFresh = true;

  public constructor(
    private readonly gl: WebGL2RenderingContext,
    private size: PixelSize
  ) {
    this.lastTarget = createBlackTarget(gl, size.width, size.height);
    this.nextTarget = this.createNext();
  }

  public get last(): Target {
    return this.lastTarget;
  }

  public get next(): Target {
    return this.nextTarget;
  }

  public get fresh(): boolean {
    return this.isFresh;
  }

  /** Makes the frame just built the last one. */
  public swap(): void {
    [this.lastTarget, this.nextTarget] = [this.nextTarget, this.lastTarget];
    this.isFresh = false;
  }

  /** Blacks out the last frame, so the next one trails nothing of it. */
  public clear(): void {
    this.isFresh = true;
    clearToBlack(this.gl, this.last);
  }

  /**
   * Builds the frames at another size. The last frame goes along, scaled:
   * the trail goes on from it, and a snapshot before the next frame shows
   * it rather than black.
   */
  public resize(size: PixelSize): void {
    const { gl, last: old } = this;
    const last = createBlackTarget(gl, size.width, size.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, old.framebuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, last.framebuffer);
    gl.blitFramebuffer(
      0,
      0,
      this.size.width,
      this.size.height,
      0,
      0,
      size.width,
      size.height,
      gl.COLOR_BUFFER_BIT,
      gl.LINEAR
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    deleteTarget(gl, old);
    deleteTarget(gl, this.next);
    this.size = size;
    this.lastTarget = last;
    this.nextTarget = this.createNext();
  }

  private createNext(): Target {
    const { gl, size } = this;
    return createTarget(gl, gl.RGBA8, size.width, size.height, gl.LINEAR);
  }
}
