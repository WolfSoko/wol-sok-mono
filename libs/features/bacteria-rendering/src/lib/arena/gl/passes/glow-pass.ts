import { emptyBounds, growBounds } from '@wolsok/feat-shared-bacteria-engine';
import {
  bindTexture,
  BOX_VERTEX,
  createProgram,
  type Program,
} from '../../../gl/gl-utils';
import {
  LOSER_SHIFT,
  MAX_GPU_COLONIES,
  RECORD_MASK,
} from '../../../gl/simulation-shaders';
import type { PaintedColony } from '../../arena-painter';
import { isEmptyBox } from '../canvas-box';
import type { PassKit, Viewport } from '../pass-kit';
import { ARENA_POSITION, HASH } from './glsl-chunks';

/**
 * The glow of what the colonies do, added over them - from the GPU
 * simulation's effects (see its `EFFECTS_FRAGMENT`):
 * - fights spark, white hot where a cell was just taken and orange at the
 *   rim, flickering as they fade
 * - eating bacteria bubble in the pink of sweet juice
 * - a colony pushing forward gleams in its own colour at the front, and
 *   leaves a fading streak behind
 */
const EFFECTS_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vNdc;
uniform sampler2D uEffects;
uniform vec2 uArena;
uniform vec3 uColors[${MAX_GPU_COLONIES}]; // 0 to 255
uniform float uTime;
out vec4 outColor;
${ARENA_POSITION}
${HASH}

const vec2 AXES[4] = vec2[4](vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0));
const vec2 DIAGONALS[4] = vec2[4](vec2(0.7, 0.7), vec2(-0.7, 0.7), vec2(0.7, -0.7), vec2(-0.7, -0.7));

float noise(vec2 cell, float t, uint salt) {
  return hash01(uvec3(uvec2(cell), uint(t) * 7u + salt));
}

void main() {
  vec2 p = arenaPosition(vNdc);
  vec2 texel = 1.0 / uArena;
  vec2 uv = p / uArena;
  vec4 here = texture(uEffects, uv);
  // A soft halo: the heat a cell and a half around, and fainter three out
  // on the diagonals, so the two rings together come out round.
  vec3 near = vec3(0.0);
  vec3 far = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    near += texture(uEffects, uv + AXES[i] * 1.5 * texel).rgb;
    far += texture(uEffects, uv + DIAGONALS[i] * 3.0 * texel).rgb;
  }
  near *= 0.25;
  far *= 0.25;
  float fight = max(here.r, max(near.r * 0.8, far.r * 0.45));
  float eat = max(here.g, near.g * 0.6);
  float move = here.b;
  if (fight + eat + move < 0.02) {
    discard;
  }

  vec2 cell = floor(p);
  vec3 color = vec3(0.0);
  float flicker = 0.55 + 0.45 * noise(cell, uTime * 24.0, 1u);
  vec3 ember = mix(vec3(1.0, 0.3, 0.04), vec3(1.0, 0.96, 0.82), here.r * here.r);
  color += ember * fight * flicker * 1.5;
  // Sparks crackle around a fight: single cells flaring white for a blink.
  if (fight > 0.08 && noise(cell, uTime * 30.0, 3u) > 0.86) {
    color += vec3(1.0, 0.9, 0.7) * fight * 1.8;
  }

  float phase = noise(cell, 0.0, 2u) * 6.2832;
  float bubble = 0.5 + 0.5 * sin(uTime * 9.0 + phase);
  color += vec3(1.0, 0.5, 0.78) * eat * (0.25 + 0.45 * bubble * bubble);

  uint packed = uint(round(texelFetch(uEffects, ivec2(cell), 0).a * 255.0));
  // The owner the glow follows sits above the last owner - see EFFECTS_FRAGMENT.
  uint owner = (packed >> ${LOSER_SHIFT}u) & ${RECORD_MASK}u;
  if (owner != 0u) {
    color += mix(uColors[owner - 1u] / 255.0, vec3(1.0), 0.45) * move * 0.35;
  }
  outColor = vec4(color, 1.0);
}`;

/** How far past the colonies the glow is drawn - its halo reaches three cells out. */
const GLOW_REACH = 4;

/** The glow of fights, meals and pushes on the GPU, light on light. */
export class GlowPass {
  private readonly program: Program;
  /** Each colony's colour, by its owner in the simulation's state. */
  private readonly colors = new Float32Array(MAX_GPU_COLONIES * 3);

  public constructor(private readonly kit: PassKit) {
    this.program = createProgram(kit.gl, BOX_VERTEX, EFFECTS_FRAGMENT, [
      'uBox',
      'uEffects',
      'uView',
      'uArena',
      'uColors[0]',
      'uTime',
    ]);
  }

  /** Adds the glow of what the colonies do over them. */
  public draw(
    colonies: readonly PaintedColony[],
    viewport: Viewport,
    timeSec: number
  ): void {
    const { gl } = this.kit;
    // Only around the colonies can anything glow - the box around all of
    // them spares the GPU the rest of the canvas.
    const colors = this.colors.fill(0);
    const around = emptyBounds();
    let effects: WebGLTexture | null = null;
    for (const layer of colonies) {
      if (layer.kind !== 'state' || layer.bounds == null) {
        continue;
      }
      effects = layer.effects;
      colors.set(layer.color.slice(0, 3), (layer.owner - 1) * 3);
      const { minX, minY, maxX, maxY } = layer.bounds;
      growBounds(around, minX, minY, maxX, maxY);
    }
    if (effects == null) {
      return;
    }
    const box = this.kit.pixelsAround(around, GLOW_REACH, viewport);
    if (isEmptyBox(box)) {
      return;
    }
    const { program } = this;
    const { uniforms } = program;
    this.kit.useBox(program, box, viewport);
    bindTexture(gl, 0, effects, uniforms['uEffects']);
    this.kit.setArena(program, viewport.view);
    // The colours go as bytes - the shader scales them.
    gl.uniform3fv(uniforms['uColors[0]'], colors);
    gl.uniform1f(uniforms['uTime'], timeSec);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.kit.useAlphaBlend();
  }
}
