import {
  CellBounds,
  type CellList,
  emptyBounds,
  GameBalance,
  growBounds,
  Rect,
  Zone,
} from '@wolsok/feat-shared-bacteria-engine';
import { GridWar } from '@wolsok/feat-shared-bacteria-engine/gpu';
import {
  ArenaFrame,
  ArenaPainter,
  CapturedLayer,
  PaintedColony,
  PainterDiagnostics,
} from '../arena-painter';
import { checkGl, diagnose, undiagnose } from '../../gl/gl-diagnostics';
import { flipRows, readFramebuffer, readTexture } from '../../gl/readback';
import { ArenaTheme } from '../arena-theme';
import { cellDensity, overcharge, strengthOf } from '../colony-energy';
import { colonyBounds } from '../slime-painter';
import { hatchPattern, lookReach, LOOKS } from '../lattice-cells';
import { jamDrops } from '../jam';
import { StateLayer } from '../colony-renderer';
import { CELLS_FRAGMENT, MAX_GPU_COLONIES } from '../../gl/simulation-shaders';
import { gpuSimulation, GpuSimulationOptions } from '../../gl/gpu-simulation';
import { rendererOf } from '../../gl/renderer';
import { splitColor } from '../../player-color';
import { GpuTimer } from '../../gl/gpu-timer';
import { Motes } from '../motes';
import {
  bindTexture,
  createProgram,
  createTarget,
  deleteTarget,
  BOX_VERTEX,
  FULLSCREEN_VERTEX,
  useExactOutput,
  Program,
  Target,
} from '../../gl/gl-utils';
import {
  canvasBox,
  type CellBox,
  isEmptyBox,
  type PixelBox,
} from './canvas-box';
import { type ArenaSize, arenaBox, inView, passBox } from './colony-box';
import { PassKit, type Viewport } from './pass-kit';
import { BlitPass } from './passes/blit-pass';
import { FloorPass } from './passes/floor-pass';
import { ShapePass } from './passes/shape-pass';
import { WallsPass } from './passes/walls-pass';
import { ShownAmbience } from './shown-ambience';
import {
  BLUR_FRAGMENT,
  COLONY_FRAGMENT,
  EFFECTS_FRAGMENT,
  MAX_TINTS,
} from './shaders';
import { FrontFx } from '../front-fx';
import {
  pushAmbience,
  pushDynamicWalls,
  pushForeground,
  pushMotes,
  ShapeBatch,
} from './shape-batch';
import {
  ColonyTint,
  TINT_MODES,
  tintApplies,
  TintMode,
  WeaponFx,
} from '../weapon-fx';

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
  /** The glow's halo reaches three cells out. */
  effects: 4,
  cells: 8,
} as const;

/** The margins of a colony's passes for a look that reaches that far past it. */
export function passMargins(reach: number): {
  colony: number;
  verticalBlur: number;
  horizontalBlur: number;
  cells: number;
} {
  return {
    colony: MARGIN.colony + reach,
    verticalBlur: MARGIN.verticalBlur + reach,
    horizontalBlur: MARGIN.horizontalBlur + reach,
    cells: MARGIN.cells + reach,
  };
}

interface Programs {
  blur: Program;
  colony: Program;
  /** A GPU colony's cells out of the simulation's state. */
  cells: Program;
  /** The glow of fights, meals and pushes. */
  effects: Program;
}

/**
 * What a colony is drawn from: its cells - uploaded from the CPU, or drawn
 * from the GPU state - and their blur, its density.
 */
interface ColonyTargets {
  cells: Target;
  density: Target;
}

/** A colony whose cells and density are ready for its pass over the frame. */
interface PreparedColony {
  /** Its place in the frame's colonies - which targets it draws from. */
  place: number;
  layer: PaintedColony;
  bounds: CellBounds;
  margin: ReturnType<typeof passMargins>;
  targets: ColonyTargets;
}

/** What the painter keeps in a context - built anew once one is restored. */
interface Resources {
  kit: PassKit;
  floor: FloorPass;
  shapes: ShapePass;
  walls: WallsPass;
  blit: BlitPass;
  programs: Programs;
  /** The first half of the separable blur, for one colony after another. */
  blur: Target;
  /** Each colony's cells and density, by its place in the frame - grown as needed. */
  colonies: ColonyTargets[];
  /** The last frame built - the next one is laid over it, for the trail. */
  trail: Target;
  /**
   * The target the next frame is built in, then swapped with the trail:
   * no frame is drawn over what a target kept (#3231).
   */
  next: Target;
}

/**
 * The arena drawn on the GPU with WebGL2: the floor and the fading trail,
 * the colonies in either look, the walls and gates, the weapons' effects
 * (see `WeaponFx`), the jam and the crosshairs. Per frame the CPU only packs each colony's cells into a small
 * texture and the shapes into one instance buffer.
 *
 * The frame is built in an offscreen texture, from the last frame's: the
 * floor laid over it at partial opacity is what leaves the trail. Two
 * textures take turns, so the floor reads the last frame as a texture and
 * writes every pixel of the new one, never blending over what a target
 * kept - some phones' GPUs brought back stale parts of a kept target after
 * power saving, smears that never faded (#3231). The finished frame is
 * copied onto the canvas.
 *
 * A lost context (the GPU was reset, or the phone reclaimed it) is rebuilt
 * once the browser restores it; nothing is drawn in between.
 */
export class GlArenaPainter implements ArenaPainter {
  public readonly kind = 'webgl';
  public readonly paintsAmbience = true;
  private resources: Resources | null = null;
  /** True once the context was handed back - it is not built again then. */
  private disposed = false;
  private theme: ArenaTheme | null = null;
  /** The zones painted into the floor. */
  private zones: readonly Zone[] = [];
  private readonly motes: Motes;
  private readonly background = new ShapeBatch();
  private readonly foreground = new ShapeBatch();
  /** The weapons going off and acting, and a batch per layer of them. */
  private readonly weapons: WeaponFx;
  /** Who is winning where the colonies fight. */
  private readonly fronts = new FrontFx();
  /** The ambience's bubbles, over the finished frame. */
  private readonly ambienceBatch = new ShapeBatch();
  /** The dish's ambience the last frame showed. */
  private readonly ambience = new ShownAmbience();
  private readonly tintCircles = new Float32Array(MAX_TINTS * 4);
  private readonly tintModes = new Float32Array(MAX_TINTS);
  private readonly cellBytes: Uint8Array;
  private readonly arena: ArenaSize;
  private readonly canvasWidth: number;
  private readonly canvasHeight: number;
  /**
   * The size of the frame's own target: the canvas's, or less on a device
   * too slow for every pixel - the copy onto the canvas scales it up.
   */
  private renderWidth: number;
  private renderHeight: number;
  /** True while the frame's target holds no frame yet to leave a trail. */
  private freshTrail = false;
  /** Cells per base cell - the jam and the crosshairs are as big on every grid. */
  private readonly unit: number;
  /** Pixels per cell the zones are painted with. */
  private readonly detail: number;
  /** What of the arena the last frame showed - for the copy of it. */
  private shownView: Rect;
  /**
   * What the last frame drew from, for the diagnostic's capture: its
   * colonies and those of them prepared. Empty before a frame and after the
   * context went.
   */
  private paintedColonies: readonly PaintedColony[] = [];
  private preparedColonies: readonly PreparedColony[] = [];

  /** A painter for the canvas, or null where WebGL2 is not available. */
  public static create(
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
    detail: number,
    unit: number
  ): GlArenaPainter | null {
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        // Keeping the drawing buffer costs a copy of the canvas every frame
        // on many GPUs - a snapshot asks for `showLastFrame` instead.
        preserveDrawingBuffer: false,
      });
    } catch {
      return null;
    }
    return gl == null
      ? null
      : new GlArenaPainter(canvas, gl, width, height, detail, unit);
  }

  private constructor(
    canvas: HTMLCanvasElement,
    private readonly gl: WebGL2RenderingContext,
    width: number,
    height: number,
    detail: number,
    unit: number
  ) {
    // Sized by `createArenaPainter`.
    this.canvasWidth = canvas.width;
    this.canvasHeight = canvas.height;
    this.renderWidth = canvas.width;
    this.renderHeight = canvas.height;
    this.unit = unit;
    this.detail = detail;
    this.arena = { width, height };
    this.shownView = { x: 0, y: 0, width, height };
    this.motes = new Motes(width, height);
    this.weapons = new WeaponFx(unit);
    this.cellBytes = new Uint8Array(width * height * 2);
    this.resources = this.setup();

    canvas.addEventListener('webglcontextlost', (event) => {
      if (this.disposed) {
        return;
      }
      // Without this the browser would never hand the context back.
      event.preventDefault();
      this.resources = null;
      this.paintedColonies = [];
      this.preparedColonies = [];
    });
    canvas.addEventListener('webglcontextrestored', () => {
      if (this.disposed) {
        return;
      }
      this.resources = this.setup();
      // The old context's queries went with it.
      this.timer = undefined;
      if (this.theme != null) {
        this.layFloor(this.theme);
      }
      this.resources.floor.setZones(this.zones);
    });
  }

  /** Each colony's colour for the glow, filled per frame. */
  private readonly effectColors = new Float32Array(MAX_GPU_COLONIES * 3);

  /**
   * A simulation that runs the war on this painter's GPU context - its
   * state is then drawn without leaving the GPU.
   */
  public createSimulation(
    balance: GameBalance,
    random: () => number,
    options: GpuSimulationOptions = {}
  ): GridWar {
    return gpuSimulation(this.gl, balance, random, options);
  }

  /** The timer of the HUD's breakdown, once asked for. */
  private timer: GpuTimer | null | undefined;

  public gpuTimer(): GpuTimer | null {
    this.timer ??= GpuTimer.create(this.gl);
    return this.timer;
  }

  /** The GPU and driver this painter's context renders with. */
  public renderer(): string {
    return rendererOf(this.gl);
  }

  public diagnose(): PainterDiagnostics {
    const diagnostics = diagnose(this.gl);
    // Whatever was raised before is nobody's pass.
    diagnostics.check('before the diagnostic');
    return {
      renderer: this.renderer(),
      errors: () => diagnostics.errors(),
      captureLayers: () => this.captureLayers(),
      stop: () => undiagnose(this.gl),
    };
  }

  /**
   * Hands the context back to the browser right away rather than once the
   * canvas is collected - a page may only hold a few WebGL contexts.
   */
  public dispose(): void {
    this.disposed = true;
    this.resources = null;
    this.timer?.dispose();
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  public setRenderScale(scale: number): void {
    const width = Math.max(1, Math.round(this.canvasWidth * scale));
    const height = Math.max(1, Math.round(this.canvasHeight * scale));
    if (width === this.renderWidth && height === this.renderHeight) {
      return;
    }
    const from = { width: this.renderWidth, height: this.renderHeight };
    this.renderWidth = width;
    this.renderHeight = height;
    const resources = this.resources;
    // Without a context, the restored one builds it at that size.
    if (resources == null) {
      return;
    }
    // The last frame goes along, scaled: the trail goes on from it, and a
    // snapshot before the next frame shows it rather than black.
    const gl = this.gl;
    const old = resources.trail;
    const trail = this.target(width, height, gl.LINEAR);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, old.framebuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, trail.framebuffer);
    gl.blitFramebuffer(
      0,
      0,
      from.width,
      from.height,
      0,
      0,
      width,
      height,
      gl.COLOR_BUFFER_BIT,
      gl.LINEAR
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    deleteTarget(gl, old);
    resources.trail = trail;
    deleteTarget(gl, resources.next);
    resources.next = this.frameTarget(width, height);
  }

  public setFloor(theme: ArenaTheme, zones: readonly Zone[]): void {
    if (this.zones !== zones) {
      this.zones = zones;
      this.resources?.floor.setZones(zones);
    }
    if (this.theme !== theme) {
      this.theme = theme;
      this.motes.reset(theme);
      this.layFloor(theme);
    }
  }

  public paint(frame: ArenaFrame): void {
    const gl = this.gl;
    const resources = this.resources;
    const theme = this.theme;
    if (resources == null || theme == null) {
      return;
    }
    const { floor, shapes, walls } = resources;
    const { view } = frame;
    // What was raised since the last frame - uploads, a resize, the timer.
    checkGl(gl, 'between frames');
    this.motes.advance(frame.deltaTimeSec);
    this.weapons.update(frame);
    // Laid before the frame's own target is bound: no switch between them.
    walls.lay(frame.walls, theme);
    checkGl(gl, 'walls layer');
    // Every colony's cells and blur before the frame's own target is bound:
    // a GPU that renders in tiles stores and loads a target at each switch.
    const colonies = this.prepareColonies(resources, frame);
    checkGl(gl, 'colony cells');
    this.paintedColonies = frame.colonies;
    this.preparedColonies = colonies;

    const target = resources.next;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    // Whatever it held is written over in full: no GPU has to load it.
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
    gl.viewport(0, 0, this.renderWidth, this.renderHeight);
    gl.disable(gl.BLEND);

    // Lay the floor over the last frame, so movement leaves a short trail.
    // A frame without a last one to trail - a fresh target, a new floor -
    // takes the floor whole, or it would show black through it.
    const alpha = frame.clear || this.freshTrail ? 1 : 0.7;
    this.freshTrail = false;
    floor.draw({ view, previous: resources.trail.texture, alpha });
    gl.enable(gl.BLEND);
    resources.kit.useAlphaBlend();
    checkGl(gl, 'floor');

    this.background.clear();
    pushMotes(this.background, theme, this.motes);
    shapes.draw(this.background, view);
    walls.draw(view);
    this.background.clear();
    pushDynamicWalls(this.background, theme, this.motes, frame.dynamicWalls);
    shapes.draw(this.background, view);
    shapes.drawMarks(this.weapons.ground, view);
    checkGl(gl, 'ground');

    for (const colony of colonies) {
      this.drawColony(frame, colony);
    }
    checkGl(gl, 'colonies');
    if (!frame.reducedMotion) {
      this.drawEffects(frame);
      checkGl(gl, 'glow');
    }
    this.fronts.update(frame);
    shapes.drawMarks(this.fronts.marks, view);
    // The weapons over the colonies - the clouds, the ice and the membrane,
    // then their flashes, shockwaves and sparks as light. The crosshairs
    // stay on top of it all.
    shapes.drawMarks(this.weapons.over, view);
    shapes.drawLight(this.weapons.light, view);

    this.foreground.clear();
    pushForeground(
      this.foreground,
      jamDrops(
        frame.nutrients,
        frame.balance.nutrientEnergy,
        frame.timeSec,
        this.unit
      ),
      frame.cursors,
      this.unit
    );
    shapes.draw(this.foreground, view);
    checkGl(gl, 'weapons and crosshairs');
    this.shownView = view;
    this.ambience.update(
      frame.ambience ?? null,
      frame.reducedMotion,
      view,
      theme.motes
    );
    resources.next = resources.trail;
    resources.trail = target;
    this.showLastFrame();
  }

  /** Copies the frame, kept in the trail, onto the canvas. */
  public showLastFrame(): void {
    const gl = this.gl;
    const resources = this.resources;
    if (resources == null) {
      return;
    }
    const { ambience } = this;
    const canvas = {
      view: this.shownView,
      width: this.canvasWidth,
      height: this.canvasHeight,
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    resources.blit.draw(resources.trail.texture, canvas, ambience);
    if (ambience.dish != null && ambience.moves) {
      gl.enable(gl.BLEND);
      resources.kit.useAlphaBlend();
      this.ambienceBatch.clear();
      pushAmbience(
        this.ambienceBatch,
        ambience.dish,
        canvas.view,
        canvas.view.width / canvas.width
      );
      resources.shapes.draw(this.ambienceBatch, canvas.view);
    }
    checkGl(gl, 'copy to canvas');
  }

  /**
   * Makes each colony in view ready to draw, in targets of its own: its
   * cells - uploaded from the CPU, or drawn straight from the GPU
   * simulation's state - blurred on the arena grid for every look but the
   * pixels.
   */
  private prepareColonies(
    resources: Resources,
    frame: ArenaFrame
  ): PreparedColony[] {
    const gl = this.gl;
    const prepared: PreparedColony[] = [];
    // Every pass here draws on the arena grid, unblended and scissored.
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, this.arena.width, this.arena.height);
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
        !inView(bounds, margin.colony, this.arena, frame.view)
      ) {
        return;
      }
      const targets = this.colonyTargets(resources, index);
      const boxOf = (reach: number) =>
        passBox(bounds, reach, this.arena, frame.view);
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
        resources.kit.useFullscreen(resources.programs.blur);
        this.scissorCells(boxOf(margin.horizontalBlur));
        this.blurPass(targets.cells.texture, resources.blur, 1, 0);
        this.scissorCells(boxOf(margin.verticalBlur));
        this.blurPass(resources.blur.texture, targets.density, 0, 1);
      }
      prepared.push({ place: index, layer, bounds, margin, targets });
    });
    gl.disable(gl.SCISSOR_TEST);
    return prepared;
  }

  /** The targets of the colony at that place in the frame, made on first use. */
  private colonyTargets(resources: Resources, index: number): ColonyTargets {
    const gl = this.gl;
    const targets = resources.colonies;
    while (targets.length <= index) {
      targets.push({
        cells: createTarget(gl, gl.RG8, this.arena.width, this.arena.height),
        density: this.target(this.arena.width, this.arena.height, gl.LINEAR),
      });
    }
    return targets[index];
  }

  /** One colony's pass over the frame, from its prepared cells and density. */
  private drawColony(frame: ArenaFrame, prepared: PreparedColony): void {
    const gl = this.gl;
    const resources = this.resources;
    if (resources == null) {
      return;
    }
    const { kit, programs } = resources;
    const { view } = frame;
    const { layer, bounds, margin, targets } = prepared;
    const { color, boostTarget, look } = layer;
    const box = this.canvasBoxOf(bounds, margin.colony, view);
    if (isEmptyBox(box)) {
      return;
    }
    const program = programs.colony;
    kit.useBox(program, box, this.frameViewport(view));
    bindTexture(gl, 0, targets.density.texture, program.uniforms['uDensity']);
    bindTexture(gl, 1, targets.cells.texture, program.uniforms['uCells']);
    kit.setArena(program, view);
    const { rgb, alpha } = splitColor(color);
    gl.uniform3f(
      program.uniforms['uColor'],
      rgb[0] / 255,
      rgb[1] / 255,
      rgb[2] / 255
    );
    gl.uniform1f(program.uniforms['uAlpha'], alpha);
    gl.uniform1i(program.uniforms['uLook'], LOOKS[look].glIndex);
    gl.uniform1f(program.uniforms['uUnit'], this.unit);
    gl.uniform1f(program.uniforms['uPixel'], view.width / this.renderWidth);
    gl.uniform1f(program.uniforms['uTime'], frame.timeSec);
    const hatch = hatchPattern(color);
    gl.uniform3f(
      program.uniforms['uHatch'],
      hatch.direction[0],
      hatch.direction[1],
      hatch.cross ? 1 : 0
    );
    gl.uniform1f(
      program.uniforms['uShimmer'],
      boostTarget == null ? -1 : frame.timeSec
    );
    if (boostTarget != null) {
      gl.uniform2f(
        program.uniforms['uBoostTarget'],
        boostTarget.x,
        boostTarget.y
      );
    }
    const tints = packTints(
      this.weapons.tints,
      color,
      this.tintCircles,
      this.tintModes
    );
    gl.uniform1i(program.uniforms['uTintCount'], tints);
    if (tints > 0) {
      gl.uniform4fv(program.uniforms['uTints[0]'], this.tintCircles);
      gl.uniform4fv(program.uniforms['uTintModes'], this.tintModes);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /**
   * The pixels of the frame's target a pass around the colony's cells
   * covers, row 0 at the bottom of the view - cut to the target, which a
   * box out of view misses altogether.
   */
  private canvasBoxOf(
    bounds: CellBounds,
    margin: number,
    view: Rect
  ): PixelBox {
    return canvasBox(
      arenaBox(bounds, margin, this.arena),
      view,
      this.renderWidth,
      this.renderHeight
    );
  }

  /** The frame's target, showing that part of the arena. */
  private frameViewport(view: Rect): Viewport {
    return { view, width: this.renderWidth, height: this.renderHeight };
  }

  /** Scissors a pass on the arena grid - its row y is arena row y. */
  private scissorCells([x0, y0, x1, y1]: CellBox): void {
    this.gl.scissor(x0, y0, x1 - x0, y1 - y0);
  }

  /** Packs the box of a CPU colony into its cells texture and uploads it. */
  private uploadCells(
    bacterias: CellList,
    balance: GameBalance,
    box: CellBox,
    cells: Target
  ): void {
    const gl = this.gl;
    const [x0, y0, x1, y1] = box;
    encodeCells(this.cellBytes, this.arena.width, bacterias, balance, box);
    if (x1 <= x0 || y1 <= y0) {
      return;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, cells.texture);
    // The box's rows, out of the arena's.
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, this.arena.width);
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
      (y0 * this.arena.width + x0) * 2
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
    const gl = this.gl;
    const resources = this.resources;
    if (resources == null) {
      return;
    }
    const program = resources.programs.cells;
    gl.bindFramebuffer(gl.FRAMEBUFFER, cells.framebuffer);
    this.scissorCells(box);
    resources.kit.useFullscreen(program);
    bindTexture(gl, 0, colony.state, program.uniforms['uState']);
    gl.uniform1ui(program.uniforms['uOwner'], colony.owner);
    gl.uniform1f(program.uniforms['uMaxEnergy'], balance.maxEnergy);
    gl.uniform1f(
      program.uniforms['uSuperMaxEnergy'],
      balance.superChargedMaxEnergy
    );
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Adds the glow of what the colonies do over them, light on light. */
  private drawEffects(frame: ArenaFrame): void {
    const gl = this.gl;
    const resources = this.resources;
    if (resources == null) {
      return;
    }
    const { kit } = resources;
    const program = resources.programs.effects;
    const { view } = frame;
    // Only around the colonies can anything glow - the box around all of
    // them spares the GPU the rest of the canvas.
    const colors = this.effectColors.fill(0);
    const around = emptyBounds();
    let effects: WebGLTexture | null = null;
    for (const layer of frame.colonies) {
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
    const box = this.canvasBoxOf(around, MARGIN.effects, view);
    if (isEmptyBox(box)) {
      return;
    }
    kit.useBox(program, box, this.frameViewport(view));
    bindTexture(gl, 0, effects, program.uniforms['uEffects']);
    kit.setArena(program, view);
    // The colours go as bytes - the shader scales them.
    gl.uniform3fv(program.uniforms['uColors[0]'], colors);
    gl.uniform1f(program.uniforms['uTime'], frame.timeSec);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    kit.useAlphaBlend();
  }

  private blurPass(
    source: WebGLTexture,
    target: Target,
    stepX: number,
    stepY: number
  ): void {
    const gl = this.gl;
    const program = this.resources?.programs.blur;
    if (program == null) {
      return;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    bindTexture(gl, 0, source, program.uniforms['uSource']);
    gl.uniform2i(program.uniforms['uStep'], stepX, stepY);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Lays another floor: painted into its texture, the old trail cleared. */
  private layFloor(theme: ArenaTheme): void {
    const gl = this.gl;
    const resources = this.resources;
    if (resources == null) {
      return;
    }
    resources.floor.setTheme(theme);
    // The next frame lays the new floor down fully, no trail of the old
    // one - and a snapshot before it shows black, not the old level.
    this.freshTrail = true;
    gl.bindFramebuffer(gl.FRAMEBUFFER, resources.trail.framebuffer);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /**
   * The layers the diagnostic saves: the frame kept as the trail, the
   * simulation's glow, and the cells and density of each colony the last
   * frame drew - read back from the GPU, which waits for it. Only a
   * colony's box is fresh in its targets; the rest is left black, so
   * nothing stale passes for a smear.
   */
  private captureLayers(): CapturedLayer[] {
    const resources = this.resources;
    if (resources == null) {
      return [];
    }
    const gl = this.gl;
    const { width, height } = this.arena;
    const trail = { width: this.renderWidth, height: this.renderHeight };
    const layers: CapturedLayer[] = [
      {
        label: 'trail',
        ...trail,
        // Row 0 of the frame is the bottom of the view.
        pixels: flipRows(
          readFramebuffer(
            gl,
            resources.trail.framebuffer,
            trail.width,
            trail.height
          ),
          trail.width,
          trail.height
        ),
      },
    ];
    const glow = glowOf(this.paintedColonies);
    if (glow != null && gl.isTexture(glow)) {
      layers.push({
        label: 'glow',
        width,
        height,
        pixels: readTexture(gl, glow, width, height),
      });
    }
    for (const { place, bounds, margin, targets } of this.preparedColonies) {
      const fresh = [
        ['cells', targets.cells, margin.cells],
        ['density', targets.density, margin.verticalBlur],
      ] as const;
      for (const [name, target, reach] of fresh) {
        const layer = {
          label: `colony ${place + 1} ${name}`,
          width,
          height,
          pixels: readFramebuffer(gl, target.framebuffer, width, height),
        };
        keepBox(layer, passBox(bounds, reach, this.arena, this.shownView));
        layers.push(layer);
      }
    }
    checkGl(gl, 'capture layers');
    return layers;
  }

  /** Compiles the programs and allocates every buffer, texture and target. */
  private setup(): Resources {
    const gl = this.gl;
    useExactOutput(gl);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    const programs: Programs = {
      blur: createProgram(gl, FULLSCREEN_VERTEX, BLUR_FRAGMENT, [
        'uSource',
        'uStep',
      ]),
      colony: createProgram(gl, BOX_VERTEX, COLONY_FRAGMENT, [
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
      ]),
      cells: createProgram(gl, FULLSCREEN_VERTEX, CELLS_FRAGMENT, [
        'uState',
        'uOwner',
        'uMaxEnergy',
        'uSuperMaxEnergy',
      ]),
      effects: createProgram(gl, BOX_VERTEX, EFFECTS_FRAGMENT, [
        'uBox',
        'uEffects',
        'uView',
        'uArena',
        'uColors[0]',
        'uTime',
      ]),
    };

    const kit = new PassKit(gl, this.arena);
    const shapes = new ShapePass(kit);
    const blur = this.target(this.arena.width, this.arena.height, gl.LINEAR);
    // Sampled smoothly: scaled up to the canvas when it is the smaller.
    const trail = this.target(this.renderWidth, this.renderHeight, gl.LINEAR);
    const next = this.frameTarget(this.renderWidth, this.renderHeight);
    this.freshTrail = true;

    return {
      kit,
      floor: new FloorPass(kit, this.detail, this.unit),
      shapes,
      walls: new WallsPass(kit, shapes, this.detail),
      blit: new BlitPass(kit),
      programs,
      blur,
      colonies: [],
      trail,
      next,
    };
  }

  /**
   * A target a frame is built in - sampled smoothly, when it is scaled up
   * to the canvas. Never cleared: each frame writes all of it.
   */
  private frameTarget(width: number, height: number): Target {
    return createTarget(this.gl, this.gl.RGBA8, width, height, this.gl.LINEAR);
  }

  /** A target to render into, cleared to black. */
  private target(width: number, height: number, filter: number): Target {
    const gl = this.gl;
    const target = createTarget(gl, gl.RGBA8, width, height, filter);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return target;
  }
}

/** The GPU simulation's glow a frame's colonies are drawn with, if any. */
function glowOf(colonies: readonly PaintedColony[]): WebGLTexture | null {
  for (const layer of colonies) {
    if (layer.kind === 'state') {
      return layer.effects;
    }
  }
  return null;
}

/** Blacks out a layer of the arena grid outside a box of it. */
export function keepBox(layer: CapturedLayer, box: CellBox): void {
  const [x0, y0, x1, y1] = box;
  const { width, height, pixels } = layer;
  const row = width * 4;
  for (let y = 0; y < height; y++) {
    const start = y * row;
    if (y < y0 || y >= y1) {
      pixels.fill(0, start, start + row);
      continue;
    }
    pixels.fill(0, start, start + x0 * 4);
    pixels.fill(0, start + x1 * 4, start + row);
  }
}
