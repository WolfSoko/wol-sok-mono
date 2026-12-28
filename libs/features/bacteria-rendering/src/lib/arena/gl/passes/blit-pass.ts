import {
  bindTexture,
  createProgram,
  FULLSCREEN_VERTEX,
  type Program,
} from '../../../gl/gl-utils';
import { glslFloat } from '../../../gl/simulation-shaders';
import { AMBIENCE, type DishAmbience } from '../../ambience';
import type { PassKit, Viewport } from '../pass-kit';
import { pushAmbience, ShapeBatch } from '../shape-batch';
import type { ShownAmbience } from '../shown-ambience';
import { ARENA_POSITION } from './glsl-chunks';
import type { ShapePass } from './shape-pass';

/**
 * Copies the finished frame onto the canvas - and, with the ambience on,
 * lays the dish's depth over it as `DishAmbience` paints it: the shadow
 * the rim throws along each edge of the arena, fading over `uReach`
 * cells, and the sheen of the glass from the canvas's top left.
 */
const BLIT_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform sampler2D uImage;
uniform bool uDepth;
uniform vec2 uArena;
uniform float uReach;
uniform vec2 uCanvas;
// The wisps of mist under the depth: centre and radius in cells, opacity.
uniform int uWispCount;
uniform vec4 uWisps[${AMBIENCE.wisps}];
uniform vec3 uMist;
out vec4 outColor;
${ARENA_POSITION}
const float RIM_SHADE = ${glslFloat(AMBIENCE.rimShade)};
const float SHEEN = ${glslFloat(AMBIENCE.sheen)};
const float SHEEN_REACH = ${glslFloat(AMBIENCE.sheenReach)};
const float WISP_MID = ${glslFloat(AMBIENCE.wispMid)};

// How dark the rim's shadow is that far in from an edge.
float rim(float inside) {
  return inside >= 0.0 && inside <= uReach
    ? RIM_SHADE * (1.0 - inside / uReach)
    : 0.0;
}

void main() {
  vec3 color = texture(uImage, (vNdc + 1.0) * 0.5).rgb;
  vec2 p = arenaPosition(vNdc);
  // Each wisp as the ambience's sprite: opaque at the centre,
  // WISP_MID at half the radius, gone at the rim.
  for (int i = 0; i < ${AMBIENCE.wisps}; i++) {
    if (i >= uWispCount) {
      break;
    }
    vec4 wisp = uWisps[i];
    vec2 d = p - wisp.xy;
    // The square root only where the wisp reaches.
    if (dot(d, d) < wisp.z * wisp.z) {
      float r = length(d) / wisp.z;
      float a = wisp.w * (r < 0.5
        ? mix(1.0, WISP_MID, r / 0.5)
        : mix(WISP_MID, 0.0, (r - 0.5) / 0.5));
      color = mix(color, uMist, a);
    }
  }
  if (uDepth) {
    color *= (1.0 - rim(p.x)) * (1.0 - rim(uArena.x - p.x))
      * (1.0 - rim(p.y)) * (1.0 - rim(uArena.y - p.y));
    // The sheen's gradient runs along the canvas's diagonal.
    vec2 uv = vec2(vNdc.x + 1.0, 1.0 - vNdc.y) * 0.5;
    float along = dot(uv, uCanvas * uCanvas) / dot(uCanvas, uCanvas);
    float sheen = SHEEN * max(0.0, 1.0 - along / SHEEN_REACH);
    color = color * (1.0 - sheen) + sheen;
  }
  outColor = vec4(color, 1.0);
}`;

/** The copy of the finished frame onto the canvas, with the ambience over it. */
export class BlitPass {
  private readonly program: Program;

  /** The ambience's bubbles. */
  private readonly bubbles = new ShapeBatch();

  public constructor(
    private readonly kit: PassKit,
    private readonly shapes: ShapePass
  ) {
    this.program = createProgram(kit.gl, FULLSCREEN_VERTEX, BLIT_FRAGMENT, [
      'uImage',
      'uDepth',
      'uWispCount',
      'uWisps[0]',
      'uMist',
      'uView',
      'uArena',
      'uReach',
      'uCanvas',
    ]);
  }

  /**
   * Copies the frame with the ambience's depth and mist, unblended, and
   * draws its bubbles over it while it moves.
   */
  public draw(
    frame: WebGLTexture,
    canvas: Viewport,
    ambience: ShownAmbience
  ): void {
    const { gl, arena } = this.kit;
    const { uniforms } = this.program;
    this.kit.useFullscreen(this.program);
    bindTexture(gl, 0, frame, uniforms['uImage']);
    gl.uniform1i(uniforms['uDepth'], ambience.dish == null ? 0 : 1);
    gl.uniform1i(uniforms['uWispCount'], ambience.wispCount);
    if (ambience.wispCount > 0) {
      gl.uniform4fv(uniforms['uWisps[0]'], ambience.wisps);
      gl.uniform3fv(uniforms['uMist'], ambience.mist);
    }
    if (ambience.dish != null) {
      this.kit.setArena(this.program, canvas.view);
      gl.uniform1f(
        uniforms['uReach'],
        AMBIENCE.rimWidth * Math.min(arena.width, arena.height)
      );
      gl.uniform2f(uniforms['uCanvas'], canvas.width, canvas.height);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (ambience.dish != null && ambience.moves) {
      this.drawBubbles(ambience.dish, canvas);
    }
  }

  private drawBubbles(dish: DishAmbience, { view, width }: Viewport): void {
    const { gl } = this.kit;
    gl.enable(gl.BLEND);
    this.kit.useAlphaBlend();
    this.bubbles.clear();
    pushAmbience(this.bubbles, dish, view, view.width / width);
    this.shapes.draw(this.bubbles, view);
  }
}
