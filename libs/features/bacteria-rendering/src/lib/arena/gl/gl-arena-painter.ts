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
import { paintArenaBackground } from '../arena-renderer';
import { layerScale, paintZoneLayer } from '../zone-decal';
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
  sharedQuad,
  createTarget,
  createTexture,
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
  clipBox,
  isEmptyBox,
  type PixelBox,
} from './canvas-box';
import {
  BLIT_FRAGMENT,
  BLUR_FRAGMENT,
  COLONY_FRAGMENT,
  EFFECTS_FRAGMENT,
  FLOOR_FRAGMENT,
  SHAPE_FRAGMENT,
  SHAPE_VERTEX,
  MAX_TINTS,
  WALLS_FRAGMENT,
} from './shaders';
import { AMBIENCE, DishAmbience } from '../ambience';
import { FrontFx } from '../front-fx';
import {
  pushAmbience,
  pushDynamicWalls,
  pushForeground,
  pushMotes,
  pushWalls,
  pushMarks,
  SHAPE_STRIDE,
  ShapeBatch,
} from './shape-batch';
import {
  ColonyTint,
  TINT_MODES,
  tintApplies,
  TintMode,
  WeaponFx,
} from '../weapon-fx';
import { MarkLayer } from '../marks';

/**
 * The texture unit the floor pass reads the last frame from - one no other
 * pass of the frame uses, unbound right after (#3231).
 */
const PREVIOUS_UNIT = 2;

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
  floor: Program;
  /** The walls, laid once into their layer. */
  walls: Program;
  blit: Program;
  blur: Program;
  colony: Program;
  shape: Program;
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

interface Resources {
  programs: Programs;
  quad: WebGLVertexArrayObject;
  shapes: WebGLVertexArrayObject;
  instances: WebGLBuffer;
  floor: WebGLTexture;
  /** The zones' layer, finer than the cells - null without zones. */
  zones: WebGLTexture | null;
  /**
   * The walls, laid once as fine as the zones - they never move, so they
   * are not drawn shape by shape every frame. Null until the first frame.
   */
  walls: Target | null;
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
  /** The marks of a layer, as instances. */
  private readonly markBatch = new ShapeBatch();
  /** The ambience's mist and bubbles, over the finished frame. */
  private readonly ambienceBatch = new ShapeBatch();
  /** What the walls' layer was laid for - laid again when either changes. */
  private wallsFor: { walls: readonly Rect[]; theme: ArenaTheme } | null = null;
  /**
   * The dish's ambience while it is on - the frame is copied with its depth
   * then, and with its mist and bubbles while it moves too.
   */
  private ambience: DishAmbience | null = null;
  private ambienceMoves = false;
  /** The wisps of mist in view the frame is copied with, four numbers each. */
  private readonly wisps = new Float32Array(AMBIENCE.wisps * 4);
  private wispCount = 0;
  private readonly mist = new Float32Array(3);
  private readonly tintCircles = new Float32Array(MAX_TINTS * 4);
  private readonly tintModes = new Float32Array(MAX_TINTS);
  private readonly cellBytes: Uint8Array;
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
  /** What of the arena the frame being painted shows. */
  private view: Rect;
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
    private readonly width: number,
    private readonly height: number,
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
    this.view = { x: 0, y: 0, width, height };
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
      // The old context's queries and layers went with it.
      this.timer = undefined;
      this.wallsFor = null;
      if (this.theme != null) {
        this.uploadFloor(this.theme);
      }
      this.uploadZones(this.zones);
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
      this.uploadZones(zones);
    }
    if (this.theme !== theme) {
      this.theme = theme;
      this.motes.reset(theme);
      this.uploadFloor(theme);
    }
  }

  public paint(frame: ArenaFrame): void {
    const gl = this.gl;
    const resources = this.resources;
    const theme = this.theme;
    if (resources == null || theme == null) {
      return;
    }
    const { programs } = resources;
    // What was raised since the last frame - uploads, a resize, the timer.
    checkGl(gl, 'between frames');
    this.motes.advance(frame.deltaTimeSec);
    this.weapons.update(frame);
    // Laid before the frame's own target is bound: no switch between them.
    this.layWalls(resources, frame.walls, theme);
    checkGl(gl, 'walls layer');
    this.view = frame.view;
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
    this.useFullscreen(programs.floor);
    bindTexture(gl, 0, resources.floor, programs.floor.uniforms['uFloor']);
    this.setView(programs.floor);
    gl.uniform2f(programs.floor.uniforms['uArena'], this.width, this.height);
    // A frame without a last one to trail - a fresh target, a new floor -
    // takes the floor whole, or it would show black through it.
    const floorAlpha = frame.clear || this.freshTrail ? 1 : 0.7;
    this.freshTrail = false;
    gl.uniform1f(programs.floor.uniforms['uAlpha'], floorAlpha);
    gl.uniform1i(
      programs.floor.uniforms['uHasZones'],
      resources.zones == null ? 0 : 1
    );
    if (resources.zones == null) {
      // A sampler is checked even where the shader skips it: pointed at
      // the floor's unit, it never meets the simulation's integer mask,
      // which would fail the draw and leave the frame undefined.
      gl.uniform1i(programs.floor.uniforms['uZones'], 0);
    } else {
      bindTexture(gl, 1, resources.zones, programs.floor.uniforms['uZones']);
    }
    bindTexture(
      gl,
      PREVIOUS_UNIT,
      resources.trail.texture,
      programs.floor.uniforms['uPrevious']
    );
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // Unbound at once: it is the target of the next frame.
    gl.activeTexture(gl.TEXTURE0 + PREVIOUS_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.enable(gl.BLEND);
    this.useAlphaBlend();
    checkGl(gl, 'floor');

    this.background.clear();
    pushMotes(this.background, theme, this.motes);
    this.drawShapes(this.background);
    this.drawWalls(resources);
    this.background.clear();
    pushDynamicWalls(this.background, theme, this.motes, frame.dynamicWalls);
    this.drawShapes(this.background);
    this.drawMarkLayer(this.weapons.ground, false);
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
    this.drawMarkLayer(this.fronts.marks, false);
    // The weapons over the colonies - the clouds, the ice and the membrane,
    // then their flashes, shockwaves and sparks as light. The crosshairs
    // stay on top of it all.
    this.drawMarkLayer(this.weapons.over, false);
    this.drawMarkLayer(this.weapons.light, true);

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
    this.drawShapes(this.foreground);
    checkGl(gl, 'weapons and crosshairs');
    this.ambience = frame.ambience ?? null;
    this.ambienceMoves = this.ambience != null && !frame.reducedMotion;
    this.packWisps(theme);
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
    const { programs } = resources;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvasWidth, this.canvasHeight);
    gl.disable(gl.BLEND);
    const blit = programs.blit;
    this.useFullscreen(blit);
    bindTexture(gl, 0, resources.trail.texture, blit.uniforms['uImage']);
    const ambience = this.ambience;
    gl.uniform1i(blit.uniforms['uDepth'], ambience == null ? 0 : 1);
    gl.uniform1i(blit.uniforms['uWispCount'], this.wispCount);
    if (this.wispCount > 0) {
      gl.uniform4fv(blit.uniforms['uWisps[0]'], this.wisps);
      gl.uniform3fv(blit.uniforms['uMist'], this.mist);
    }
    if (ambience != null) {
      this.setView(blit);
      gl.uniform2f(blit.uniforms['uArena'], this.width, this.height);
      gl.uniform1f(
        blit.uniforms['uReach'],
        AMBIENCE.rimWidth * Math.min(this.width, this.height)
      );
      gl.uniform2f(
        blit.uniforms['uCanvas'],
        this.canvasWidth,
        this.canvasHeight
      );
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (ambience != null && this.ambienceMoves) {
      this.drawAmbience(ambience);
    }
    checkGl(gl, 'copy to canvas');
  }

  /**
   * Takes the frame's wisps of mist in view - none without the ambience's
   * motion.
   */
  private packWisps(theme: ArenaTheme): void {
    this.wispCount = 0;
    const ambience = this.ambience;
    if (ambience == null || !this.ambienceMoves) {
      return;
    }
    const wisps = this.wisps;
    ambience.forEachWisp(this.view, (x, y, radius, alpha) => {
      const at = this.wispCount++ * 4;
      wisps[at] = x;
      wisps[at + 1] = y;
      wisps[at + 2] = radius;
      wisps[at + 3] = alpha;
    });
    const [r, g, b] = theme.motes;
    this.mist[0] = r / 255;
    this.mist[1] = g / 255;
    this.mist[2] = b / 255;
  }

  /** The ambience's bubbles, over the frame on the canvas. */
  private drawAmbience(ambience: DishAmbience): void {
    const gl = this.gl;
    gl.enable(gl.BLEND);
    this.useAlphaBlend();
    this.ambienceBatch.clear();
    pushAmbience(
      this.ambienceBatch,
      ambience,
      this.view,
      this.view.width / this.canvasWidth
    );
    this.drawShapes(this.ambienceBatch);
  }

  /**
   * Lays the walls into their layer, as fine as the zones' - once per
   * level and look, the walls being the level's and never moving.
   */
  private layWalls(
    resources: Resources,
    walls: readonly Rect[],
    theme: ArenaTheme
  ): void {
    if (this.wallsFor?.walls === walls && this.wallsFor.theme === theme) {
      return;
    }
    this.wallsFor = { walls, theme };
    // A level without walls has no layer to lay - nor to draw.
    if (walls.length === 0) {
      return;
    }
    const gl = this.gl;
    const scale = layerScale(this.detail);
    const width = this.width * scale;
    const height = this.height * scale;
    resources.walls ??= createTarget(gl, gl.RGBA8, width, height, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, resources.walls.framebuffer);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    // Straight colours over a premultiplied layer leave it premultiplied.
    this.useAlphaBlend();
    this.background.clear();
    pushWalls(this.background, theme, walls);
    // All of the arena, row 0 of the layer at its top - as the zones' is.
    const view = this.view;
    this.view = {
      x: 0,
      y: this.height,
      width: this.width,
      height: -this.height,
    };
    this.drawShapes(this.background);
    this.view = view;
  }

  /** The walls' layer over the floor and its specks. */
  private drawWalls(resources: Resources): void {
    const walls = resources.walls;
    if (walls == null || this.wallsFor?.walls.length === 0) {
      return;
    }
    const gl = this.gl;
    const program = resources.programs.walls;
    this.useFullscreen(program);
    bindTexture(gl, 0, walls.texture, program.uniforms['uWalls']);
    this.setView(program);
    gl.uniform2f(program.uniforms['uArena'], this.width, this.height);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.useAlphaBlend();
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
    gl.viewport(0, 0, this.width, this.height);
    gl.enable(gl.SCISSOR_TEST);
    frame.colonies.forEach((layer, index) => {
      const bounds =
        layer.kind === 'cells' ? colonyBounds(layer.cells) : layer.bounds;
      // A look that reaches past the colony - the lattice looks, with
      // their cells and tiles - is drawn that much further out, and every
      // pass before the drawing moves out with it, or it would read stale
      // density.
      const margin = passMargins(lookReach(layer.look, this.unit));
      if (bounds == null || !this.inView(bounds, margin.colony)) {
        return;
      }
      const targets = this.colonyTargets(resources, index);
      // Only the box around the colony, as far as it is in view, is
      // packed, blurred and drawn - the rest of the arena would be bytes to
      // upload and fragments the GPU works on to discard them.
      if (layer.kind === 'cells') {
        this.uploadCells(
          layer.cells,
          frame.balance,
          this.passBox(bounds, margin.cells),
          targets.cells
        );
      }
      if (layer.kind === 'state') {
        this.drawCellsFromState(
          layer,
          bounds,
          frame.balance,
          margin.cells,
          targets.cells
        );
      }
      if (LOOKS[layer.look].fromDensity) {
        this.useFullscreen(resources.programs.blur);
        this.scissorCells(bounds, margin.horizontalBlur);
        this.blurPass(targets.cells.texture, resources.blur, 1, 0);
        this.scissorCells(bounds, margin.verticalBlur);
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
        cells: createTarget(gl, gl.RG8, this.width, this.height),
        density: this.target(this.width, this.height, gl.LINEAR),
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
    const { programs } = resources;
    const { layer, bounds, margin, targets } = prepared;
    const { color, boostTarget, look } = layer;
    const box = this.canvasBoxOf(bounds, margin.colony);
    if (isEmptyBox(box)) {
      return;
    }
    const program = programs.colony;
    this.useBox(program, box);
    bindTexture(gl, 0, targets.density.texture, program.uniforms['uDensity']);
    bindTexture(gl, 1, targets.cells.texture, program.uniforms['uCells']);
    this.setView(program);
    gl.uniform2f(program.uniforms['uArena'], this.width, this.height);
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
    gl.uniform1f(
      program.uniforms['uPixel'],
      this.view.width / this.renderWidth
    );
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

  /** The colony's cells grown by a margin, clamped to the arena. */
  private box(bounds: CellBounds, margin: number): CellBox {
    return [
      Math.max(0, bounds.minX - margin),
      Math.max(0, bounds.minY - margin),
      Math.min(this.width, bounds.maxX + 1 + margin),
      Math.min(this.height, bounds.maxY + 1 + margin),
    ];
  }

  /**
   * The pixels of the frame's target a pass around the colony's cells
   * covers, row 0 at the bottom of the view - cut to the target, which a
   * box out of view misses altogether.
   */
  private canvasBoxOf(bounds: CellBounds, margin: number): PixelBox {
    return canvasBox(
      this.box(bounds, margin),
      this.view,
      this.renderWidth,
      this.renderHeight
    );
  }

  /**
   * Readies a pass onto the frame's target to draw only its box: a quad of
   * the box, never a scissor, which some Android GPUs (Mali) got wrong on
   * the frame's target while it was kept from frame to frame - old frames
   * came back inside the scissored box (#3174).
   */
  private useBox(program: Program, box: PixelBox): void {
    this.gl.useProgram(program.program);
    this.gl.bindVertexArray(this.resources?.quad ?? null);
    const [x0, y0, x1, y1] = clipBox(box, this.renderWidth, this.renderHeight);
    this.gl.uniform4f(program.uniforms['uBox'], x0, y0, x1, y1);
  }

  /** Hands a pass that draws onto the canvas the part of the arena it shows. */
  private setView(program: Program): void {
    const { x, y, width, height } = this.view;
    this.gl.uniform4f(program.uniforms['uView'], x, y, width, height);
  }

  /** True when any of the colony's box, grown by the margin, is in view. */
  private inView(bounds: CellBounds, margin: number): boolean {
    const [x0, y0, x1, y1] = this.box(bounds, margin);
    const { x, y, width, height } = this.view;
    return x0 < x + width && x1 > x && y0 < y + height && y1 > y;
  }

  /**
   * The colony's box grown by a margin, cut to the view grown by the same
   * margin: a pass on the arena grid only has to cover what the passes
   * after it read of the cells in view. The margins grow from one pass to
   * the one before it, so each still covers what the next one reads.
   */
  private passBox(bounds: CellBounds, margin: number): CellBox {
    const [x0, y0, x1, y1] = this.box(bounds, margin);
    const { x, y, width, height } = this.view;
    const left = Math.max(x0, Math.floor(x) - margin);
    const top = Math.max(y0, Math.floor(y) - margin);
    return [
      left,
      top,
      Math.max(left, Math.min(x1, Math.ceil(x + width) + margin)),
      Math.max(top, Math.min(y1, Math.ceil(y + height) + margin)),
    ];
  }

  /** Scissors a pass on the arena grid - its row y is arena row y. */
  private scissorCells(bounds: CellBounds, margin: number): void {
    const [x0, y0, x1, y1] = this.passBox(bounds, margin);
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
    encodeCells(this.cellBytes, this.width, bacterias, balance, box);
    if (x1 <= x0 || y1 <= y0) {
      return;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, cells.texture);
    // The box's rows, out of the arena's.
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, this.width);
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
      (y0 * this.width + x0) * 2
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
    bounds: CellBounds,
    balance: GameBalance,
    /** How far past the bounds to draw - what the horizontal blur reads. */
    margin: number,
    cells: Target
  ): void {
    const gl = this.gl;
    const resources = this.resources;
    if (resources == null) {
      return;
    }
    const program = resources.programs.cells;
    gl.bindFramebuffer(gl.FRAMEBUFFER, cells.framebuffer);
    this.scissorCells(bounds, margin);
    this.useFullscreen(program);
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
    const program = this.resources?.programs.effects;
    if (program == null) {
      return;
    }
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
    const box = this.canvasBoxOf(around, MARGIN.effects);
    if (isEmptyBox(box)) {
      return;
    }
    this.useBox(program, box);
    bindTexture(gl, 0, effects, program.uniforms['uEffects']);
    this.setView(program);
    gl.uniform2f(program.uniforms['uArena'], this.width, this.height);
    // The colours go as bytes - the shader scales them.
    gl.uniform3fv(program.uniforms['uColors[0]'], colors);
    gl.uniform1f(program.uniforms['uTime'], frame.timeSec);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.useAlphaBlend();
  }

  /**
   * A layer of marks - the weapons' or the fronts' - `light` adds it over
   * the frame as light.
   */
  private drawMarkLayer(layer: MarkLayer, light: boolean): void {
    if (layer.count === 0) {
      return;
    }
    const gl = this.gl;
    this.markBatch.clear();
    pushMarks(this.markBatch, layer);
    if (light) {
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
    }
    this.drawShapes(this.markBatch);
    if (light) {
      this.useAlphaBlend();
    }
  }

  /** The blending everything but the glow is drawn with. */
  private useAlphaBlend(): void {
    const gl = this.gl;
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA
    );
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

  /** Draws a batch of shapes in one instanced call. */
  private drawShapes(batch: ShapeBatch): void {
    const gl = this.gl;
    const resources = this.resources;
    if (resources == null || batch.count === 0) {
      return;
    }
    const program = resources.programs.shape;
    gl.useProgram(program.program);
    this.setView(program);
    gl.bindVertexArray(resources.shapes);
    gl.bindBuffer(gl.ARRAY_BUFFER, resources.instances);
    gl.bufferData(gl.ARRAY_BUFFER, batch.instances, gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, batch.count);
    gl.bindVertexArray(null);
  }

  private useFullscreen(program: Program): void {
    this.gl.useProgram(program.program);
    this.gl.bindVertexArray(this.resources?.quad ?? null);
  }

  /**
   * Paints a level's zones once, as fine as the canvas shows them, and
   * hands them to the GPU - smoothly sampled, for soft edges.
   */
  private uploadZones(zones: readonly Zone[]): void {
    const gl = this.gl;
    const resources = this.resources;
    if (resources == null) {
      return;
    }
    if (resources.zones != null) {
      gl.deleteTexture(resources.zones);
      resources.zones = null;
    }
    const layer = paintZoneLayer(
      this.width,
      this.height,
      zones,
      this.detail,
      this.unit
    );
    if (layer === null) {
      return;
    }
    resources.zones = createTexture(
      gl,
      gl.RGBA8,
      layer.width,
      layer.height,
      gl.LINEAR
    );
    gl.bindTexture(gl.TEXTURE_2D, resources.zones);
    // Premultiplied, so the smooth sampling of an edge never darkens it.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      layer.width,
      layer.height,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array(layer.data.buffer)
    );
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  /** Paints a level's floor once and hands it to the GPU. */
  private uploadFloor(theme: ArenaTheme): void {
    const gl = this.gl;
    const resources = this.resources;
    if (resources == null) {
      return;
    }
    const pixels = paintArenaBackground(
      new Uint8ClampedArray(this.width * this.height * 4),
      this.width,
      this.height,
      theme
    );
    gl.bindTexture(gl.TEXTURE_2D, resources.floor);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      this.width,
      this.height,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array(pixels.buffer)
    );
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
    const { width, height } = this;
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
        keepBox(layer, this.passBox(bounds, reach));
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
      floor: createProgram(gl, FULLSCREEN_VERTEX, FLOOR_FRAGMENT, [
        'uFloor',
        'uZones',
        'uHasZones',
        'uPrevious',
        'uView',
        'uArena',
        'uAlpha',
      ]),
      walls: createProgram(gl, FULLSCREEN_VERTEX, WALLS_FRAGMENT, [
        'uWalls',
        'uView',
        'uArena',
      ]),
      blit: createProgram(gl, FULLSCREEN_VERTEX, BLIT_FRAGMENT, [
        'uImage',
        'uDepth',
        'uWispCount',
        'uWisps[0]',
        'uMist',
        'uView',
        'uArena',
        'uReach',
        'uCanvas',
      ]),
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
      shape: createProgram(gl, SHAPE_VERTEX, SHAPE_FRAGMENT, ['uView']),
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

    const { vao: quad, corners } = sharedQuad(gl);

    const shapes = gl.createVertexArray();
    gl.bindVertexArray(shapes);
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const instances = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    const stride = SHAPE_STRIDE * 4;
    for (let attribute = 0; attribute < 4; attribute++) {
      const location = attribute + 1;
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(
        location,
        4,
        gl.FLOAT,
        false,
        stride,
        attribute * 16
      );
      gl.vertexAttribDivisor(location, 1);
    }
    gl.bindVertexArray(null);

    const floor = createTexture(
      gl,
      gl.RGBA8,
      this.width,
      this.height,
      gl.NEAREST
    );
    const blur = this.target(this.width, this.height, gl.LINEAR);
    // Sampled smoothly: scaled up to the canvas when it is the smaller.
    const trail = this.target(this.renderWidth, this.renderHeight, gl.LINEAR);
    const next = this.frameTarget(this.renderWidth, this.renderHeight);
    this.freshTrail = true;

    return {
      programs,
      quad,
      shapes,
      instances,
      floor,
      zones: null,
      walls: null,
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
