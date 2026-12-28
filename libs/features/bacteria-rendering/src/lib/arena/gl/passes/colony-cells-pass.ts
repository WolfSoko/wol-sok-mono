import type {
  CellBounds,
  CellList,
  GameBalance,
} from '@wolsok/feat-shared-bacteria-engine';
import {
  bindTexture,
  createBlackTarget,
  createProgram,
  createTarget,
  FULLSCREEN_VERTEX,
  type Program,
  type Target,
} from '../../../gl/gl-utils';
import { CELLS_FRAGMENT } from '../../../gl/simulation-shaders';
import type { ArenaFrame, PaintedColony } from '../../arena-painter';
import { cellDensity, overcharge, strengthOf } from '../../colony-energy';
import type { StateLayer } from '../../colony-renderer';
import { lookReach, LOOKS } from '../../lattice-cells';
import { colonyBounds } from '../../slime-painter';
import type { CellBox } from '../canvas-box';
import { inView, passBox } from '../colony-box';
import type { PassKit } from '../pass-kit';

/**
 * One axis of the colony blur, on the arena grid. The kernel 1-2-3-2-1 is a
 * 3 cell box applied twice - what melts neighbours into one blob - and the
 * edges are clamped, as on the CPU.
 */
const BLUR_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform ivec2 uStep;
out vec4 outColor;
void main() {
  ivec2 size = textureSize(uSource, 0);
  ivec2 cell = ivec2(gl_FragCoord.xy);
  float weights[5] = float[5](1.0, 2.0, 3.0, 2.0, 1.0);
  vec4 sum = vec4(0.0);
  for (int i = -2; i <= 2; i++) {
    ivec2 at = clamp(cell + uStep * i, ivec2(0), size - 1);
    sum += texelFetch(uSource, at, 0) * weights[i + 2];
  }
  outColor = sum / 9.0;
}`;

/**
 * Packs a colony into the cells texture, two bytes per arena cell: its
 * density - 0 for an empty cell, from 0.55 up for a bacterium, by its
 * strength - and its overcharge. This is all the CPU does for a colony; the
 * blur, the outline, the gloss and the shimmer run on the GPU.
 *
 * Only the cells in `box` are packed, the rest of `out` is left as it was:
 * what is uploaded and read this frame is no more than that box.
 */
export function encodeCells(
  out: Uint8Array,
  width: number,
  bacterias: CellList,
  balance: GameBalance,
  box: CellBox
): void {
  const [x0, y0, x1, y1] = box;
  for (let y = y0; y < y1; y++) {
    out.fill(0, (y * width + x0) * 2, (y * width + x1) * 2);
  }
  const { x: xs, y: ys, energy: energies, length } = bacterias;
  for (let i = 0; i < length; i++) {
    const x = xs[i];
    const y = ys[i];
    const energy = energies[i];
    if (x < x0 || x >= x1 || y < y0 || y >= y1) {
      continue;
    }
    const index = (y * width + x) * 2;
    out[index] = Math.round(255 * cellDensity(strengthOf(energy, balance)));
    out[index + 1] = Math.round(255 * overcharge(energy, balance));
  }
}

/**
 * How far beyond its cells each pass of a colony runs. The colony is drawn
 * 3 cells out - the blur spreads it by two, the slope of the slime reads one
 * more. Each pass reads past its own box, so the one before it has to cover
 * that too: the slime reads the vertical blur 1 cell further out, the
 * vertical blur reads the horizontal one 2 rows further out, the horizontal
 * blur the cells 2 columns. A pass that read past what was blurred this
 * frame would pick up stale density - the other colony's, where the two
 * meet. A look that reaches further past the colony, like the lattice
 * looks with their cells and tiles, moves the whole chain out by its reach
 * ({@link passMargins}).
 */
const MARGIN = {
  colony: 3,
  verticalBlur: 4,
  horizontalBlur: 6,
  cells: 8,
} as const;

interface PassMargins {
  readonly colony: number;
  readonly verticalBlur: number;
  readonly horizontalBlur: number;
  readonly cells: number;
}

/** The margins of a colony's passes for a look that reaches that far past it. */
export function passMargins(reach: number): PassMargins {
  return {
    colony: MARGIN.colony + reach,
    verticalBlur: MARGIN.verticalBlur + reach,
    horizontalBlur: MARGIN.horizontalBlur + reach,
    cells: MARGIN.cells + reach,
  };
}

/**
 * What a colony is drawn from: its cells - uploaded from the CPU, or drawn
 * from the GPU state - and their blur, its density.
 */
export interface ColonyTargets {
  cells: Target;
  density: Target;
}

/** A colony whose cells and density are ready for its pass over the frame. */
export interface PreparedColony {
  /** Its place in the frame's colonies - which targets it draws from. */
  place: number;
  layer: PaintedColony;
  bounds: CellBounds;
  margin: PassMargins;
  targets: ColonyTargets;
}

/**
 * Readies the colonies for {@link ColonyPass}: the cells of each and their
 * blur, on the arena grid. It binds targets of its own, so it runs before
 * the frame's is bound: a GPU that renders in tiles stores and loads a
 * target at each switch.
 */
export class ColonyCellsPass {
  /** A GPU colony's cells out of the simulation's state. */
  private readonly cellsProgram: Program;
  private readonly blurProgram: Program;
  /** The first half of the separable blur, for one colony after another. */
  private readonly blur: Target;
  /** Each colony's targets, by its place in the frame - grown as needed. */
  private readonly targets: ColonyTargets[] = [];
  /** The cells of a CPU colony, packed for the upload. */
  private readonly cellBytes: Uint8Array;

  public constructor(
    private readonly kit: PassKit,
    /** Cells per base cell - the looks reach as far on every grid. */
    private readonly unit: number
  ) {
    const { gl, arena } = kit;
    this.cellsProgram = createProgram(gl, FULLSCREEN_VERTEX, CELLS_FRAGMENT, [
      'uState',
      'uOwner',
      'uMaxEnergy',
      'uSuperMaxEnergy',
    ]);
    this.blurProgram = createProgram(gl, FULLSCREEN_VERTEX, BLUR_FRAGMENT, [
      'uSource',
      'uStep',
    ]);
    this.blur = createBlackTarget(gl, arena.width, arena.height);
    this.cellBytes = new Uint8Array(arena.width * arena.height * 2);
  }

  /**
   * Makes each colony in view ready to draw, in targets of its own: its
   * cells - uploaded from the CPU, or drawn straight from the GPU
   * simulation's state - blurred on the arena grid for every look but the
   * pixels.
   */
  public prepare(
    frame: Pick<ArenaFrame, 'colonies' | 'view' | 'balance'>
  ): PreparedColony[] {
    const { gl } = this.kit;
    const prepared: PreparedColony[] = [];
    // Every pass here draws on the arena grid, unblended and scissored.
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, this.kit.arena.width, this.kit.arena.height);
    gl.enable(gl.SCISSOR_TEST);
    frame.colonies.forEach((layer, index) => {
      const bounds =
        layer.kind === 'cells' ? colonyBounds(layer.cells) : layer.bounds;
      // A look that reaches past the colony - the lattice looks, with
      // their cells and tiles - is drawn that much further out, and every
      // pass before the drawing moves out with it, or it would read stale
      // density.
      const margin = passMargins(lookReach(layer.look, this.unit));
      if (
        bounds == null ||
        !inView(bounds, margin.colony, this.kit.arena, frame.view)
      ) {
        return;
      }
      const targets = this.targetsAt(index);
      const boxOf = (reach: number) =>
        passBox(bounds, reach, this.kit.arena, frame.view);
      // Only the box around the colony, as far as it is in view, is
      // packed, blurred and drawn - the rest of the arena would be bytes to
      // upload and fragments the GPU works on to discard them.
      if (layer.kind === 'cells') {
        this.uploadCells(
          layer.cells,
          frame.balance,
          boxOf(margin.cells),
          targets.cells
        );
      }
      if (layer.kind === 'state') {
        this.drawCellsFromState(
          layer,
          frame.balance,
          boxOf(margin.cells),
          targets.cells
        );
      }
      if (LOOKS[layer.look].fromDensity) {
        this.kit.useFullscreen(this.blurProgram);
        this.scissorCells(boxOf(margin.horizontalBlur));
        this.blurPass(targets.cells.texture, this.blur, 1, 0);
        this.scissorCells(boxOf(margin.verticalBlur));
        this.blurPass(this.blur.texture, targets.density, 0, 1);
      }
      prepared.push({ place: index, layer, bounds, margin, targets });
    });
    gl.disable(gl.SCISSOR_TEST);
    return prepared;
  }

  /** The targets of the colony at that place in the frame, made on first use. */
  private targetsAt(index: number): ColonyTargets {
    const { gl } = this.kit;
    const { width, height } = this.kit.arena;
    const targets = this.targets;
    while (targets.length <= index) {
      targets.push({
        cells: createTarget(gl, gl.RG8, width, height),
        density: createBlackTarget(gl, width, height),
      });
    }
    return targets[index];
  }

  /** Scissors a pass on the arena grid - its row y is arena row y. */
  private scissorCells([x0, y0, x1, y1]: CellBox): void {
    this.kit.gl.scissor(x0, y0, x1 - x0, y1 - y0);
  }

  /** Packs the box of a CPU colony into its cells texture and uploads it. */
  private uploadCells(
    bacterias: CellList,
    balance: GameBalance,
    box: CellBox,
    cells: Target
  ): void {
    const { gl } = this.kit;
    const [x0, y0, x1, y1] = box;
    encodeCells(this.cellBytes, this.kit.arena.width, bacterias, balance, box);
    if (x1 <= x0 || y1 <= y0) {
      return;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, cells.texture);
    // The box's rows, out of the arena's.
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, this.kit.arena.width);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      x0,
      y0,
      x1 - x0,
      y1 - y0,
      gl.RG,
      gl.UNSIGNED_BYTE,
      this.cellBytes,
      (y0 * this.kit.arena.width + x0) * 2
    );
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
  }

  /**
   * Draws a GPU colony's cells out of the simulation's state into the cells
   * texture - nothing crosses to the CPU. Only the box the blur reads is
   * drawn, all of it: cells of other colonies come out empty, so nothing
   * of them is left in there.
   */
  private drawCellsFromState(
    colony: StateLayer,
    balance: GameBalance,
    /** What the horizontal blur reads. */
    box: CellBox,
    cells: Target
  ): void {
    const { gl } = this.kit;
    const program = this.cellsProgram;
    gl.bindFramebuffer(gl.FRAMEBUFFER, cells.framebuffer);
    this.scissorCells(box);
    this.kit.useFullscreen(program);
    bindTexture(gl, 0, colony.state, program.uniforms['uState']);
    gl.uniform1ui(program.uniforms['uOwner'], colony.owner);
    gl.uniform1f(program.uniforms['uMaxEnergy'], balance.maxEnergy);
    gl.uniform1f(
      program.uniforms['uSuperMaxEnergy'],
      balance.superChargedMaxEnergy
    );
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private blurPass(
    source: WebGLTexture,
    target: Target,
    stepX: number,
    stepY: number
  ): void {
    const { gl } = this.kit;
    const program = this.blurProgram;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    bindTexture(gl, 0, source, program.uniforms['uSource']);
    gl.uniform2i(program.uniforms['uStep'], stepX, stepY);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
