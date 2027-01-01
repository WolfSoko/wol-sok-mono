import { DecimalPipe, DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import {
  attachOrbitInput,
  BUILDERS,
  cameraFloats,
  CAMERA_VIEWS,
  drawBoxes,
  drawRays,
  LabState,
  LICENSES_URL,
  LightKind,
  OrbitCamera,
  OrbitTarget,
  PixelHit,
  SIDE_IDS,
  SideId,
  SideState,
  variantKey,
} from '@wolsok/feat-shared-bvh-lab';
import { BvhControlsComponent } from './bvh-controls.component';
import { BvhDividerComponent } from './bvh-divider.component';
import { BVH_LAB_FACTORY, BvhLabHandle } from './bvh-lab-factory';
import { BvhLayersComponent } from './bvh-layers.component';
import { BvhLightComponent } from './bvh-light.component';
import { BvhNumbersComponent } from './bvh-numbers.component';
import { BvhRayBarComponent } from './bvh-ray-bar.component';
import { BvhSettingsStore } from './bvh-settings.store';
import { RayPlayer } from './ray-player';
import { StageCamera } from './stage-camera';
import { EMPTY_HISTORY, remember, rowsOf } from './variant-history';

const STATUS_TEXT: Readonly<Record<LabState['status'], string>> = {
  loading: 'Generating the scene …',
  building: 'Building the tree …',
  tracing: 'Tracing …',
  ready: '',
  failed: '',
};

/** What a row of the table was made from. */
interface Measurement {
  readonly frame: SideState['frame'];
  /** null with the simple light */
  readonly light: SideState['light'];
}

/** From this size on the drawer leaves enough of the picture free, in pixels. */
const ROOM_FOR_BOTH = { width: 1000, height: 500 };

/** The BVH playground: the ray-traced stage, its layers, builders and numbers. */
@Component({
  selector: 'feat-lazy-bvh-lab-page',
  imports: [
    BvhControlsComponent,
    BvhDividerComponent,
    BvhLayersComponent,
    BvhLightComponent,
    BvhNumbersComponent,
    BvhRayBarComponent,
    DecimalPipe,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
  ],
  providers: [BvhSettingsStore, RayPlayer, StageCamera],
  templateUrl: './bvh-lab.component.html',
  styleUrl: './bvh-lab.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BvhLabComponent {
  protected readonly store = inject(BvhSettingsStore);
  private readonly document = inject(DOCUMENT);
  private readonly createLab = inject(BVH_LAB_FACTORY);
  private readonly bench = viewChild.required<ElementRef<HTMLElement>>('bench');
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly screen =
    viewChild.required<ElementRef<HTMLElement>>('screen');

  protected readonly views = CAMERA_VIEWS;
  protected readonly licensesUrl = LICENSES_URL;
  protected readonly canFullscreen = this.document.fullscreenEnabled ?? false;

  private readonly toggle = viewChild('toggle', {
    read: ElementRef<HTMLElement>,
  });

  protected readonly isFullscreen = signal(false);
  /** the drawer with the controls in fullscreen */
  protected readonly controlsOpen = signal(false);

  private readonly lab = signal<BvhLabHandle | null>(null);
  private readonly stageCamera = inject(StageCamera);
  private readonly camera = this.stageCamera.camera;
  protected readonly player = inject(RayPlayer);
  private readonly overlay =
    viewChild.required<ElementRef<HTMLCanvasElement>>('overlay');
  private readonly boxOverlay =
    viewChild.required<ElementRef<HTMLCanvasElement>>('boxOverlay');
  // other settings must not draw thousands of boxes again
  private readonly boxesOn = computed(() => this.store.settings().boxes);
  private readonly comparing = computed(() => this.store.settings().compare);
  private readonly divider = computed(() => this.store.settings().divider);
  /** the boxes of each side, which a new state does not always change */
  private readonly boxes = computed(() => this.state()?.boxes ?? null);
  /** counts the full pictures: only from one the depth can be read */
  private readonly pictures = computed(
    () => {
      const sides = this.state()?.sides;
      return [sides?.a?.frame, sides?.b?.frame];
    },
    { equal: (one, other) => one.every((frame, side) => frame === other[side]) }
  );
  /** the stage in device pixels, and how many of them make a CSS pixel */
  private readonly stageSize = signal({ width: 0, height: 0, density: 1 });
  private readonly history = signal(EMPTY_HISTORY);
  protected readonly state = signal<LabState | null>(null);
  /** where the pointer rests on the stage, 0–1 */
  private pointer: Parameters<OrbitTarget['point']>[0] = null;
  /** the last state of each side that went into the history */
  private readonly recorded: Record<SideId, Measurement | null> = {
    a: null,
    b: null,
  };
  protected readonly pixel = signal<PixelHit | null>(null);

  /** Names what the numbers depend on besides the builder. */
  private readonly view = computed(() => {
    const { size, harp, bounces, sun, sunHeight, lamps } =
      this.store.settings();
    // the one in use, since "Auto" can change over from the GPU to the CPU
    const renderer = this.state()?.renderer;
    const light =
      this.state()?.light === 'full' ? [bounces, sun, sunHeight, lamps] : null;
    return JSON.stringify([this.camera(), size, harp, renderer, light]);
  });
  protected readonly rows = computed(() => rowsOf(this.history(), this.view()));
  /** the variants on show, as the table names them */
  protected readonly current = computed(() => {
    const { variants, compare } = this.store.settings();
    return (compare ? SIDE_IDS : (['a'] as const)).map((side) =>
      variantKey(variants[side])
    );
  });
  /** what stands on each side of the divider */
  protected readonly sideLabels = computed(() => {
    const { variants } = this.store.settings();
    const sides = this.state()?.sides;
    return SIDE_IDS.map((side) => {
      const shown = sides?.[side];
      // the steps of the variant chosen before would stand under the new name
      const current =
        shown && variantKey(shown.variant) === variantKey(variants[side]);
      const { builder, width } = variants[side];
      const { label } = BUILDERS.find(({ id }) => id === builder) ?? {
        label: builder,
      };
      return {
        side,
        label: `${label} · ${width} boxes`,
        steps: current ? (shown.frame?.averageSteps ?? null) : null,
      };
    });
  });
  /** how far the picture has come, for the side that is behind */
  protected readonly passes = computed(() => {
    const { compare, passes } = this.store.settings();
    const state = this.state();
    if (state?.light !== 'full') {
      return null;
    }
    const sides = (compare ? SIDE_IDS : (['a'] as const)).map(
      (side) => state.sides[side]?.passes ?? 0
    );
    const done = Math.min(...sides);
    // fewer may be wanted now than there are
    return done === 0 ? null : `Pass ${done} of ${Math.max(done, passes)}`;
  });
  protected readonly statusText = computed(
    () => STATUS_TEXT[this.state()?.status ?? 'loading']
  );
  protected readonly rendererName = computed(() => {
    switch (this.state()?.renderer) {
      case 'webgpu':
        return 'WebGPU';
      case 'cpu':
        return 'CPU (WebAssembly)';
      default:
        return '…';
    }
  });

  public constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.start(destroyRef);
      this.followFullscreen(destroyRef);
    });
    effect(() => this.lab()?.updateSettings(this.store.settings()));
    effect(() => {
      this.lab()?.moveCamera(this.camera());
      // the numbers under the pointer belong to the last view
      this.pixel.set(null);
    });
    effect(() => this.drawRay());
    effect(() => this.drawLevel());
  }

  protected show(camera: OrbitCamera): void {
    this.stageCamera.show(camera);
  }

  /** The ray of a pixel; for the keyboard the one in the middle. */
  protected followRay(place = { x: 0.5, y: 0.5 }): void {
    this.lab()?.followRay(place.x, place.y);
  }

  protected closeRay(): void {
    this.lab()?.stopRay();
    // the button that had the focus goes away
    this.stage().nativeElement.focus();
  }

  protected restart(): void {
    this.lab()?.restart();
  }

  protected toggleFullscreen(): void {
    if (this.isFullscreen()) {
      void this.document.exitFullscreen?.();
      return;
    }
    // not the stage alone: only what is inside the element stays visible
    void this.bench().nativeElement.requestFullscreen?.();
  }

  private followFullscreen(destroyRef: DestroyRef): void {
    const follow = () => {
      const fullscreen =
        this.document.fullscreenElement === this.bench().nativeElement;
      if (
        !fullscreen &&
        this.toggle()?.nativeElement === this.document.activeElement
      ) {
        // the button goes away, the keyboard stays at the picture
        this.stage().nativeElement.focus();
      }
      this.isFullscreen.set(fullscreen);
      // where there is room for both, the controls are there at once
      this.controlsOpen.set(fullscreen && this.hasRoomForBoth());
    };
    this.document.addEventListener('fullscreenchange', follow);
    destroyRef.onDestroy(() =>
      this.document.removeEventListener('fullscreenchange', follow)
    );
  }

  private hasRoomForBoth(): boolean {
    const { clientWidth, clientHeight } = this.bench().nativeElement;
    return (
      clientWidth >= ROOM_FOR_BOTH.width && clientHeight >= ROOM_FOR_BOTH.height
    );
  }

  /** The open drawer would hide the steps of the ray where space is short. */
  private makeWayForTheSteps(): void {
    if (this.controlsOpen() && !this.hasRoomForBoth()) {
      this.controlsOpen.set(false);
      // the button that was pressed may have gone with the drawer
      this.stage().nativeElement.focus();
    }
  }

  private start(destroyRef: DestroyRef): void {
    const stage = this.stage().nativeElement;
    const lab = this.createLab({
      newCanvas: () => this.newCanvas(),
      settings: this.store.settings(),
      camera: this.camera(),
      onState: (state) => this.receive(state),
    });
    destroyRef.onDestroy(() => lab.destroy());
    destroyRef.onDestroy(
      attachOrbitInput(stage, {
        turn: (yaw, pitch) => this.stageCamera.turn(yaw, pitch),
        zoom: (factor) => this.stageCamera.zoom(factor),
        pick: (place) => this.followRay(place),
        point: (place) => {
          this.pointer = place;
          this.readPixel();
        },
      })
    );
    this.stageCamera.connect(
      (box, current) => lab.lookAtRay(box, current),
      (camera) => lab.leaveTheWall(camera)
    );
    this.watchSize(stage, lab, destroyRef);
    this.lab.set(lab);
  }

  private receive(state: LabState): void {
    this.state.set(state);
    const followed = untracked(this.player.ray);
    if (state.ray !== followed) {
      if (state.ray && state.ray.pick !== followed?.pick) {
        this.makeWayForTheSteps();
      }
      this.player.receive(state.ray);
    }
    if (state.status === 'loading' || state.status === 'building') {
      // the numbers under the pointer belong to the last tree
      this.pixel.set(null);
    }
    if (state.compareProblem !== null) {
      // the message stays, the switch goes back
      this.store.update({ compare: false });
    }
    if (
      state.lightProblem !== null &&
      untracked(this.store.settings).light === 'full'
    ) {
      // the message stays; choosing "Full" again is then a change
      this.store.update({ light: 'simple' });
    }
    if (state.status === 'ready') {
      // the pointer may have rested while the picture changed under it
      this.readPixel();
    }
    for (const side of SIDE_IDS) {
      this.record(side, state.sides[side], state.light, followed !== null);
    }
  }

  private readPixel(): void {
    const { pointer } = this;
    const lab = untracked(this.lab);
    this.pixel.set(pointer && lab ? lab.inspect(pointer.x, pointer.y) : null);
  }

  /** Each traced image goes into the table once. */
  private record(
    side: SideId,
    state: SideState | null,
    kind: LightKind,
    besideRay: boolean
  ): void {
    const light = kind === 'full' ? (state?.light ?? null) : null;
    if (!state?.frame || (kind === 'full' && !light)) {
      return;
    }
    const last = this.recorded[side];
    if (last?.frame === state.frame && last.light === light) {
      return;
    }
    this.recorded[side] = { frame: state.frame, light };
    // beside a ray the numbers are those of a view nobody chose
    if (besideRay || untracked(this.player.ray)) {
      return;
    }
    const view = untracked(this.view);
    this.history.update((history) =>
      remember(history, view, { ...state, light })
    );
  }

  /** The boxes of a level over the picture, each tree on its side. */
  private drawLevel(): void {
    const boxes = this.boxes();
    const on = this.boxesOn();
    const compare = this.comparing();
    const divider = this.divider();
    const camera = this.camera();
    // once a full picture is there, it hides what is behind it
    this.pictures();
    const lab = this.lab();
    const context = on ? this.penOn(this.boxOverlay().nativeElement) : null;
    if (!context) {
      return;
    }
    const { width, height, density } = this.stageSize();
    drawBoxes(
      context,
      { width, height },
      density,
      cameraFloats(camera, width / Math.max(1, height)),
      (compare ? SIDE_IDS : (['a'] as const)).flatMap((side) => {
        const words = boxes?.[side]?.words;
        return words
          ? [
              {
                words,
                depthAt: lab?.depthOf(side) ?? null,
                ...this.columnsOf(side, compare, divider),
              },
            ]
          : [];
      })
    );
  }

  /** The part of the picture a side has, 0–1 across it. */
  private columnsOf(
    side: SideId,
    compare: boolean,
    divider: number
  ): { readonly from: number; readonly to: number } {
    return {
      from: side === 'b' ? divider : 0,
      to: side === 'a' && compare ? divider : 1,
    };
  }

  /** A canvas as large as the stage, ready to draw on. */
  private penOn(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
    const { width, height } = this.stageSize();
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    return canvas.getContext('2d');
  }

  /** The boxes of the step over the picture, each variant on its side. */
  private drawRay(): void {
    const ray = this.player.ray()?.ray;
    const walks = this.player.progress();
    const { width, height, density } = this.stageSize();
    const { compare, divider } = this.store.settings();
    const camera = cameraFloats(this.camera(), width / Math.max(1, height));
    const context = ray ? this.penOn(this.overlay().nativeElement) : null;
    if (!ray || !context) {
      return;
    }
    drawRays(
      context,
      { width, height },
      density,
      camera,
      walks
        .filter(({ side }) => compare || side === 'a')
        .map(({ side, steps, index, finished }) => ({
          ray,
          step: steps[index],
          finished,
          ...this.columnsOf(side, compare, divider),
        }))
    );
  }

  /** A canvas keeps its first kind of context, so each renderer gets its own. */
  private newCanvas(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.dataset['testid'] = 'bvh-canvas';
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    this.screen().nativeElement.replaceChildren(canvas);
    return canvas;
  }

  private watchSize(
    stage: HTMLElement,
    lab: BvhLabHandle,
    destroyRef: DestroyRef
  ): void {
    const report = () => {
      const density = globalThis.devicePixelRatio || 1;
      const size = {
        width: Math.round(stage.clientWidth * density),
        height: Math.round(stage.clientHeight * density),
      };
      this.stageSize.set({ ...size, density });
      lab.resize(size);
    };
    report();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(report);
    observer.observe(stage);
    destroyRef.onDestroy(() => observer.disconnect());
  }
}
