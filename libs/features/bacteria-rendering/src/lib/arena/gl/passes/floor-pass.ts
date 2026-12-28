import type { Rect, Zone } from '@wolsok/feat-shared-bacteria-engine';
import {
  bindTexture,
  createProgram,
  createTexture,
  FULLSCREEN_VERTEX,
  type Program,
} from '../../../gl/gl-utils';
import { paintArenaBackground } from '../../arena-renderer';
import type { ArenaTheme } from '../../arena-theme';
import { paintZoneLayer } from '../../zone-decal';
import type { PassKit } from '../pass-kit';
import { ARENA_POSITION } from './glsl-chunks';

/**
 * The texture unit the floor pass reads the last frame from - one no other
 * pass of the frame uses, unbound right after (#3231).
 */
const PREVIOUS_UNIT = 2;

/**
 * Lays the floor over the last frame - at partial opacity, which fades what
 * moved into a short trail, or fully to clear it. The last frame is read as
 * a texture of the same size, one texel per pixel, and every pixel of the
 * new frame is written unblended: nothing depends on what a GPU keeps of a
 * render target between frames, which some phones' drivers got wrong after
 * power saving (#3231).
 */
const FLOOR_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform sampler2D uFloor;
// The zones' layer over the floor - finer than the cells, and sampled
// smoothly, so their edges are soft. Premultiplied.
uniform sampler2D uZones;
uniform bool uHasZones;
// The last frame, as big as this one.
uniform sampler2D uPrevious;
uniform vec2 uArena;
uniform float uAlpha;
out vec4 outColor;
${ARENA_POSITION}
void main() {
  vec2 p = arenaPosition(vNdc);
  ivec2 cell = clamp(ivec2(floor(p)), ivec2(0), ivec2(uArena) - 1);
  vec3 floorColor = texelFetch(uFloor, cell, 0).rgb;
  vec4 zones = uHasZones ? texture(uZones, p / uArena) * uAlpha : vec4(0.0);
  // Premultiplied: the floor faded by uAlpha, then the zones over it faded
  // alike - as two passes one over the other would lay them.
  vec3 laid = zones.rgb + (1.0 - zones.a) * floorColor * uAlpha;
  float cover = 1.0 - (1.0 - zones.a) * (1.0 - uAlpha);
  vec3 previous = texelFetch(uPrevious, ivec2(gl_FragCoord.xy), 0).rgb;
  outColor = vec4(laid + previous * (1.0 - cover), 1.0);
}`;

/** What the floor is laid with in one frame. */
export interface FloorDraw {
  /** The part of the arena the frame shows. */
  view: Rect;
  /** The last frame - never the target this one is drawn into. */
  previous: WebGLTexture;
  /** How much of the last frame the floor covers: 1 leaves no trail. */
  alpha: number;
}

/** The floor with the zones painted into it, laid over the last frame. */
export class FloorPass {
  private readonly program: Program;
  private readonly floor: WebGLTexture;
  /** The zones' layer, finer than the cells - null without zones. */
  private zones: WebGLTexture | null = null;

  public constructor(
    private readonly kit: PassKit,
    /** Pixels per cell the zones are painted with. */
    private readonly detail: number,
    /** Cells per base cell - the zones' marks are as big on every grid. */
    private readonly unit: number
  ) {
    const { gl, arena } = kit;
    this.program = createProgram(gl, FULLSCREEN_VERTEX, FLOOR_FRAGMENT, [
      'uFloor',
      'uZones',
      'uHasZones',
      'uPrevious',
      'uView',
      'uArena',
      'uAlpha',
    ]);
    this.floor = createTexture(
      gl,
      gl.RGBA8,
      arena.width,
      arena.height,
      gl.NEAREST
    );
  }

  /** Paints a level's floor once and hands it to the GPU. */
  public setTheme(theme: ArenaTheme): void {
    const { gl, arena } = this.kit;
    const { width, height } = arena;
    const pixels = paintArenaBackground(
      new Uint8ClampedArray(width * height * 4),
      width,
      height,
      theme
    );
    gl.bindTexture(gl.TEXTURE_2D, this.floor);
    this.upload(width, height, pixels);
  }

  /**
   * Paints a level's zones once, as fine as the canvas shows them, and
   * hands them to the GPU - smoothly sampled, for soft edges.
   */
  public setZones(zones: readonly Zone[]): void {
    const { gl, arena } = this.kit;
    if (this.zones != null) {
      gl.deleteTexture(this.zones);
      this.zones = null;
    }
    const layer = paintZoneLayer(
      arena.width,
      arena.height,
      zones,
      this.detail,
      this.unit
    );
    if (layer === null) {
      return;
    }
    const { width, height, data } = layer;
    this.zones = createTexture(gl, gl.RGBA8, width, height, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, this.zones);
    // Premultiplied, so the smooth sampling of an edge never darkens it.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.upload(width, height, data);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  /** Writes every pixel of the frame's target - draw it unblended. */
  public draw({ view, previous, alpha }: FloorDraw): void {
    const { gl } = this.kit;
    const { uniforms } = this.program;
    this.kit.useFullscreen(this.program);
    bindTexture(gl, 0, this.floor, uniforms['uFloor']);
    this.kit.setArena(this.program, view);
    gl.uniform1f(uniforms['uAlpha'], alpha);
    gl.uniform1i(uniforms['uHasZones'], this.zones == null ? 0 : 1);
    if (this.zones == null) {
      // A sampler is checked even where the shader skips it: pointed at
      // the floor's unit, it never meets the simulation's integer mask,
      // which would fail the draw and leave the frame undefined.
      gl.uniform1i(uniforms['uZones'], 0);
    } else {
      bindTexture(gl, 1, this.zones, uniforms['uZones']);
    }
    bindTexture(gl, PREVIOUS_UNIT, previous, uniforms['uPrevious']);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // Unbound at once: it is the target of the next frame.
    gl.activeTexture(gl.TEXTURE0 + PREVIOUS_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /** Fills the bound texture. */
  private upload(
    width: number,
    height: number,
    pixels: Uint8ClampedArray
  ): void {
    const { gl } = this.kit;
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      width,
      height,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array(pixels.buffer)
    );
  }
}
