import type { Rect } from '@wolsok/feat-shared-bacteria-engine';
import {
  bindTexture,
  createProgram,
  createTarget,
  FULLSCREEN_VERTEX,
  type Program,
  type Target,
} from '../../../gl/gl-utils';
import type { ArenaTheme } from '../../arena-theme';
import { layerScale } from '../../zone-decal';
import type { PassKit } from '../pass-kit';
import { pushWalls, ShapeBatch } from '../shape-batch';
import { ARENA_POSITION } from './glsl-chunks';
import type { ShapePass } from './shape-pass';

/**
 * The level's walls, laid once into a layer as fine as the zones' -
 * premultiplied, and sampled smoothly.
 */
const WALLS_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform sampler2D uWalls;
uniform vec2 uArena;
out vec4 outColor;
${ARENA_POSITION}
void main() {
  outColor = texture(uWalls, arenaPosition(vNdc) / uArena);
}`;

/**
 * The level's walls. They never move, so they are not drawn shape by shape
 * every frame but laid once into a layer, as fine as the zones'.
 */
export class WallsPass {
  private readonly program: Program;
  private readonly batch = new ShapeBatch();
  /** Made for the first level with walls. */
  private layer: Target | null = null;
  /** What the layer was laid for - laid again when either changes. */
  private laidFor: { walls: readonly Rect[]; theme: ArenaTheme } | null = null;

  public constructor(
    private readonly kit: PassKit,
    private readonly shapes: ShapePass,
    /** Pixels per cell the layers painted once are as fine as. */
    private readonly detail: number
  ) {
    this.program = createProgram(kit.gl, FULLSCREEN_VERTEX, WALLS_FRAGMENT, [
      'uWalls',
      'uView',
      'uArena',
    ]);
  }

  /**
   * Lays the walls into their layer, once per level and look. Binds that
   * layer's target, so call it before the frame's own is bound.
   */
  public lay(walls: readonly Rect[], theme: ArenaTheme): void {
    if (this.laidFor?.walls === walls && this.laidFor.theme === theme) {
      return;
    }
    this.laidFor = { walls, theme };
    // A level without walls has no layer to lay - nor to draw.
    if (walls.length === 0) {
      return;
    }
    const { gl, arena } = this.kit;
    const scale = layerScale(this.detail);
    const width = arena.width * scale;
    const height = arena.height * scale;
    this.layer ??= createTarget(gl, gl.RGBA8, width, height, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layer.framebuffer);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    // Straight colours over a premultiplied layer leave it premultiplied.
    this.kit.useAlphaBlend();
    this.batch.clear();
    pushWalls(this.batch, theme, walls);
    // All of the arena, row 0 of the layer at its top - as the zones' is.
    this.shapes.draw(this.batch, {
      x: 0,
      y: arena.height,
      width: arena.width,
      height: -arena.height,
    });
  }

  /** Draws the walls' layer over the floor and its specks. */
  public draw(view: Rect): void {
    if (this.layer == null || this.laidFor?.walls.length === 0) {
      return;
    }
    const { gl } = this.kit;
    this.kit.useFullscreen(this.program);
    bindTexture(gl, 0, this.layer.texture, this.program.uniforms['uWalls']);
    this.kit.setArena(this.program, view);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.kit.useAlphaBlend();
  }
}
