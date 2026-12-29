import {
  bindTexture,
  BOX_VERTEX,
  createProgram,
  type Program,
} from '../../../gl/gl-utils';
import { splitColor } from '../../../player-color';
import { hatchPattern, LOOKS } from '../../lattice-cells';
import {
  type ColonyTint,
  TINT_MODES,
  tintApplies,
  type TintMode,
} from '../../weapon-fx/colony-tint';
import { isEmptyBox } from '../canvas-box';
import type { PassKit, Viewport } from '../pass-kit';
import type { PreparedColony } from './colony-cells-pass';
import { COLONY_FRAGMENT, MAX_TINTS } from './colony-shader';

/** Each tint mode's number in the colony shader. */
const TINT_INDEX = Object.fromEntries(
  TINT_MODES.map((mode, index) => [mode, index])
) as Record<TintMode, number>;

/**
 * Packs the weapons' tints that shade a colony - the one drawn in that
 * colour - for the colony shader: centre, radius and strength in
 * `circles`, the mode's number in `modes`. Returns how many there are, at
 * most {@link MAX_TINTS}.
 */
export function packTints(
  tints: readonly ColonyTint[],
  colonyColor: readonly number[],
  circles: Float32Array,
  modes: Float32Array
): number {
  let count = 0;
  for (const tint of tints) {
    if (count >= MAX_TINTS) {
      break;
    }
    if (!tintApplies(tint, colonyColor)) {
      continue;
    }
    const at = count * 4;
    circles[at] = tint.x;
    circles[at + 1] = tint.y;
    circles[at + 2] = tint.radius;
    circles[at + 3] = tint.strength;
    modes[count] = TINT_INDEX[tint.mode];
    count++;
  }
  return count;
}

/** What the colonies of one frame are drawn with. */
export interface ColonyDraw {
  /** The frame's target. */
  viewport: Viewport;
  timeSec: number;
  /** How the weapons acting now shade the colonies. */
  tints: readonly ColonyTint[];
}

/** A colony over the frame, in its look, from its cells and density. */
export class ColonyPass {
  private readonly program: Program;
  private readonly tintCircles = new Float32Array(MAX_TINTS * 4);
  private readonly tintModes = new Float32Array(MAX_TINTS);

  public constructor(
    private readonly kit: PassKit,
    /** Cells per base cell - the looks are as big on every grid. */
    private readonly unit: number
  ) {
    this.program = createProgram(kit.gl, BOX_VERTEX, COLONY_FRAGMENT, [
      'uBox',
      'uDensity',
      'uCells',
      'uView',
      'uArena',
      'uColor',
      'uAlpha',
      'uLook',
      'uShimmer',
      'uBoostTarget',
      'uUnit',
      'uPixel',
      'uHatch',
      'uTime',
      'uTintCount',
      'uTints[0]',
      'uTintModes',
    ]);
  }

  public draw(
    { layer, bounds, margin, targets }: PreparedColony,
    { viewport, timeSec, tints }: ColonyDraw
  ): void {
    const { gl } = this.kit;
    const { view } = viewport;
    const { color, boostTarget, look } = layer;
    const box = this.kit.pixelsAround(bounds, margin.colony, viewport);
    if (isEmptyBox(box)) {
      return;
    }
    const { program } = this;
    const { uniforms } = program;
    this.kit.useBox(program, box, viewport);
    bindTexture(gl, 0, targets.density.texture, uniforms['uDensity']);
    bindTexture(gl, 1, targets.cells.texture, uniforms['uCells']);
    this.kit.setArena(program, view);
    const { rgb, alpha } = splitColor(color);
    gl.uniform3f(uniforms['uColor'], rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
    gl.uniform1f(uniforms['uAlpha'], alpha);
    gl.uniform1i(uniforms['uLook'], LOOKS[look].glIndex);
    gl.uniform1f(uniforms['uUnit'], this.unit);
    gl.uniform1f(uniforms['uPixel'], view.width / viewport.width);
    gl.uniform1f(uniforms['uTime'], timeSec);
    const hatch = hatchPattern(color);
    gl.uniform3f(
      uniforms['uHatch'],
      hatch.direction[0],
      hatch.direction[1],
      hatch.cross ? 1 : 0
    );
    gl.uniform1f(uniforms['uShimmer'], boostTarget == null ? -1 : timeSec);
    if (boostTarget != null) {
      gl.uniform2f(uniforms['uBoostTarget'], boostTarget.x, boostTarget.y);
    }
    const count = packTints(tints, color, this.tintCircles, this.tintModes);
    gl.uniform1i(uniforms['uTintCount'], count);
    if (count > 0) {
      gl.uniform4fv(uniforms['uTints[0]'], this.tintCircles);
      gl.uniform4fv(uniforms['uTintModes'], this.tintModes);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
