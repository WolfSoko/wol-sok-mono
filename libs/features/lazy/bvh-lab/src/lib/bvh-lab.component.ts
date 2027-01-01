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
  CAMERA_VIEWS,
  LabState,
  LICENSES_URL,
  orbit,
  OrbitCamera,
  OrbitTarget,
  PixelHit,
  SIDE_IDS,
  SideId,
  SideState,
  variantKey,
  zoom,
} from '@wolsok/feat-shared-bvh-lab';
import { BvhControlsComponent } from './bvh-controls.component';
import { BvhDividerComponent } from './bvh-divider.component';
import { BVH_LAB_FACTORY, BvhLabHandle } from './bvh-lab-factory';
import { BvhLayersComponent } from './bvh-layers.component';
import { BvhNumbersComponent } from './bvh-numbers.component';
import { BvhSettingsStore } from './bvh-settings.store';
import { EMPTY_HISTORY, remember, rowsOf } from './variant-history';

const STATUS_TEXT: Readonly<Record<LabState['status'], string>> = {
  loading: 'Generating the scene …',
  building: 'Building the tree …',
  tracing: 'Tracing …',
  ready: '',
  failed: '',
};

/** From this width on the drawer leaves most of the picture free, in pixels. */
const ROOM_FOR_BOTH = 1000;

/** The BVH playground: the ray-traced stage, its layers, builders and numbers. */
@Component({
  selector: 'feat-lazy-bvh-lab-page',
  imports: [
    BvhControlsComponent,
    BvhDividerComponent,
    BvhLayersComponent,
    BvhNumbersComponent,
    DecimalPipe,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
  ],
  providers: [BvhSettingsStore],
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
  private readonly camera = signal<OrbitCamera>(CAMERA_VIEWS[0].camera);
  private readonly history = signal(EMPTY_HISTORY);
  protected readonly state = signal<LabState | null>(null);
  /** where the pointer rests on the stage, 0–1 */
  private pointer: Parameters<OrbitTarget['point']>[0] = null;
  /** the last state of each side that went into the history */
  private readonly recorded: Record<SideId, SideState | null> = {
    a: null,
    b: null,
  };
  protected readonly pixel = signal<PixelHit | null>(null);

  /** Names what the numbers depend on besides the builder. */
  private readonly view = computed(() => {
    const { size, harp } = this.store.settings();
    // the one in use, since "Auto" can change over from the GPU to the CPU
    const renderer = this.state()?.renderer;
    return JSON.stringify([this.camera(), size, harp, renderer]);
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
  }

  protected show(camera: OrbitCamera): void {
    this.camera.set(camera);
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
      this.controlsOpen.set(
        fullscreen && this.bench().nativeElement.clientWidth >= ROOM_FOR_BOTH
      );
    };
    this.document.addEventListener('fullscreenchange', follow);
    destroyRef.onDestroy(() =>
      this.document.removeEventListener('fullscreenchange', follow)
    );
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
        turn: (yaw, pitch) =>
          this.camera.update((camera) => orbit(camera, yaw, pitch)),
        zoom: (factor) => this.camera.update((camera) => zoom(camera, factor)),
        point: (place) => {
          this.pointer = place;
          this.readPixel();
        },
      })
    );
    this.watchSize(stage, lab, destroyRef);
    this.lab.set(lab);
  }

  private receive(state: LabState): void {
    this.state.set(state);
    if (state.status === 'loading' || state.status === 'building') {
      // the numbers under the pointer belong to the last tree
      this.pixel.set(null);
    }
    if (state.compareProblem !== null) {
      // the message stays, the switch goes back
      this.store.update({ compare: false });
    }
    if (state.status === 'ready') {
      // the pointer may have rested while the picture changed under it
      this.readPixel();
    }
    for (const side of SIDE_IDS) {
      this.record(side, state.sides[side]);
    }
  }

  private readPixel(): void {
    const { pointer } = this;
    const lab = untracked(this.lab);
    this.pixel.set(pointer && lab ? lab.inspect(pointer.x, pointer.y) : null);
  }

  /** Each traced image goes into the table once. */
  private record(side: SideId, state: SideState | null): void {
    if (!state?.frame || state.frame === this.recorded[side]?.frame) {
      return;
    }
    this.recorded[side] = state;
    const view = untracked(this.view);
    this.history.update((history) => remember(history, view, state));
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
      const ratio = globalThis.devicePixelRatio || 1;
      lab.resize({
        width: Math.round(stage.clientWidth * ratio),
        height: Math.round(stage.clientHeight * ratio),
      });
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
