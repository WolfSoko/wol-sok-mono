import { GameBalance, Rect, Zone } from '@wolsok/feat-shared-bacteria-engine';
import { GridWar } from '@wolsok/feat-shared-bacteria-engine/gpu';
import { checkGl, diagnose, undiagnose } from '../../gl/gl-diagnostics';
import { useExactOutput } from '../../gl/gl-utils';
import { gpuSimulation, GpuSimulationOptions } from '../../gl/gpu-simulation';
import { GpuTimer } from '../../gl/gpu-timer';
import { rendererOf } from '../../gl/renderer';
import {
  ArenaFrame,
  ArenaPainter,
  CapturedLayer,
  PaintedColony,
  PainterDiagnostics,
} from '../arena-painter';
import { ArenaTheme } from '../arena-theme';
import { FrontFx } from '../front-fx';
import { jamDrops } from '../jam';
import { Motes } from '../motes';
import { WeaponFx } from '../weapon-fx/weapon-fx';
import type { ArenaSize } from './colony-box';
import { FrameTargets } from './frame-targets';
import { captureLayers } from './layer-capture';
import { PassKit, type PixelSize } from './pass-kit';
import { BlitPass } from './passes/blit-pass';
import {
  ColonyCellsPass,
  type PreparedColony,
} from './passes/colony-cells-pass';
import { ColonyPass } from './passes/colony-pass';
import { FloorPass } from './passes/floor-pass';
import { GlowPass } from './passes/glow-pass';
import { ShapePass } from './passes/shape-pass';
import { WallsPass } from './passes/walls-pass';
import {
  pushDynamicWalls,
  pushForeground,
  pushMotes,
  ShapeBatch,
} from './shape-batch';
import { ShownAmbience } from './shown-ambience';

/** What the painter keeps in a context - built anew once one is restored. */
interface Resources {
  kit: PassKit;
  floor: FloorPass;
  shapes: ShapePass;
  walls: WallsPass;
  blit: BlitPass;
  colonyCells: ColonyCellsPass;
  colonies: ColonyPass;
  glow: GlowPass;
  frames: FrameTargets;
}

/**
 * The arena drawn on the GPU with WebGL2: the floor and the fading trail,
 * the colonies in either look, the walls and gates, the weapons' effects
 * (see `WeaponFx`), the jam and the crosshairs. Per frame
 * the CPU only packs each colony's cells into a small texture and the
 * shapes into one instance buffer.
 *
 * It is the composition root of the passes in `passes/`: it owns the
 * context and the order of the frame, each pass its program and textures.
 *
 * The frame is built in an offscreen texture, from the last frame's: the
 * floor laid over it at partial opacity is what leaves the trail
 * ({@link FrameTargets}). The finished frame is copied onto the canvas.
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
  /** The dish's ambience the last frame showed. */
  private readonly ambience = new ShownAmbience();
  private readonly arena: ArenaSize;
  /** The canvas in pixels. */
  private readonly canvasSize: PixelSize;
  /**
   * The size of the frame's own target: the canvas's, or less on a device
   * too slow for every pixel - the copy onto the canvas scales it up.
   */
  private frameSize: PixelSize;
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
    /** Pixels per cell the zones are painted with. */
    private readonly detail: number,
    /** Cells per base cell - the jam and the crosshairs are as big on every grid. */
    private readonly unit: number
  ) {
    // Sized by `createArenaPainter`.
    this.canvasSize = { width: canvas.width, height: canvas.height };
    this.frameSize = this.canvasSize;
    this.arena = { width, height };
    this.shownView = { x: 0, y: 0, width, height };
    this.motes = new Motes(width, height);
    this.weapons = new WeaponFx(unit);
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
    const width = Math.max(1, Math.round(this.canvasSize.width * scale));
    const height = Math.max(1, Math.round(this.canvasSize.height * scale));
    if (width === this.frameSize.width && height === this.frameSize.height) {
      return;
    }
    this.frameSize = { width, height };
    // Without a context, the restored one builds the targets at that size.
    this.resources?.frames.resize(this.frameSize);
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
    const { frames, shapes, walls } = resources;
    const { view } = frame;
    // What was raised since the last frame - uploads, a resize, the timer.
    checkGl(gl, 'between frames');
    this.motes.advance(frame.deltaTimeSec);
    this.weapons.update(frame);
    // Laid before the frame's own target is bound: no switch between them.
    walls.lay(frame.walls, theme);
    checkGl(gl, 'walls layer');
    // The colonies' targets too, for the same reason.
    const colonies = resources.colonyCells.prepare(frame);
    checkGl(gl, 'colony cells');
    this.paintedColonies = frame.colonies;
    this.preparedColonies = colonies;

    const viewport = { view, ...this.frameSize };
    gl.bindFramebuffer(gl.FRAMEBUFFER, frames.next.framebuffer);
    // Whatever it held is written over in full: no GPU has to load it.
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
    gl.viewport(0, 0, viewport.width, viewport.height);
    gl.disable(gl.BLEND);

    // Lay the floor over the last frame, so movement leaves a short trail.
    // A frame without a last one to trail - a fresh target, a new floor -
    // takes the floor whole, or it would show black through it.
    const alpha = frame.clear || frames.fresh ? 1 : 0.7;
    resources.floor.draw({ view, previous: frames.last.texture, alpha });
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

    const { timeSec } = frame;
    const { tints } = this.weapons;
    for (const colony of colonies) {
      resources.colonies.draw(colony, { viewport, timeSec, tints });
    }
    checkGl(gl, 'colonies');
    if (!frame.reducedMotion) {
      resources.glow.draw(frame.colonies, viewport, timeSec);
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
        timeSec,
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
    frames.swap();
    this.showLastFrame();
  }

  /** Copies the frame, kept in the trail, onto the canvas. */
  public showLastFrame(): void {
    const gl = this.gl;
    const resources = this.resources;
    if (resources == null) {
      return;
    }
    const canvas = { view: this.shownView, ...this.canvasSize };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    resources.blit.draw(resources.frames.last.texture, canvas, this.ambience);
    checkGl(gl, 'copy to canvas');
  }

  /** Lays another floor: painted into its texture, the old trail cleared. */
  private layFloor(theme: ArenaTheme): void {
    this.resources?.floor.setTheme(theme);
    // The next frame lays the new floor down fully, no trail of the old
    // one - and a snapshot before it shows black, not the old level.
    this.resources?.frames.clear();
  }

  private captureLayers(): CapturedLayer[] {
    if (this.resources == null) {
      return [];
    }
    return captureLayers(this.gl, this.arena, {
      lastFrame: this.resources.frames.last,
      viewport: { view: this.shownView, ...this.frameSize },
      painted: this.paintedColonies,
      prepared: this.preparedColonies,
    });
  }

  /** Compiles the programs and allocates every buffer, texture and target. */
  private setup(): Resources {
    const gl = this.gl;
    useExactOutput(gl);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    const kit = new PassKit(gl, this.arena);
    const shapes = new ShapePass(kit);
    return {
      kit,
      floor: new FloorPass(kit, this.detail, this.unit),
      shapes,
      walls: new WallsPass(kit, shapes, this.detail),
      blit: new BlitPass(kit, shapes),
      colonyCells: new ColonyCellsPass(kit, this.unit),
      colonies: new ColonyPass(kit, this.unit),
      glow: new GlowPass(kit),
      frames: new FrameTargets(gl, this.frameSize),
    };
  }
}
