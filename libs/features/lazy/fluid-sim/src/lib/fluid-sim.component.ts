import {
  afterNextRender,
  afterRenderEffect,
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
import {
  attachPointerInput,
  backendLabel,
  FluidBackendKind,
  FluidUnsupportedError,
} from '@wolsok/feat-shared-fluid-sim';
import { FluidControlsComponent } from './fluid-controls.component';
import { FluidSettingsStore } from './fluid-settings.store';
import {
  FLUID_SIMULATION_FACTORY,
  FluidSimulationHandle,
} from './fluid-simulation-factory';

type Status = 'starting' | 'running' | 'unsupported' | 'failed';

/** Splats dropped when a simulation starts, so the canvas is never empty. */
const START_SPLATS = 6;
/** Splats the "Random splats" button drops. */
const RANDOM_SPLATS = 8;
/** How long "Copied" shows after copying the settings, in milliseconds. */
const COPIED_MS = 2000;

/** One attempt at a simulation: a fresh canvas each, see `createFluidSimulation`. */
interface CanvasRequest {
  readonly attempt: number;
}

/**
 * The fluid simulation example: the core on a canvas, an overlay with the
 * backend, the frame rate and a few actions, and every setting below it.
 */
@Component({
  selector: 'feat-lazy-fluid-sim-page',
  imports: [FluidControlsComponent, MatButtonModule, MatIconModule],
  providers: [FluidSettingsStore],
  templateUrl: './fluid-sim.component.html',
  styleUrl: './fluid-sim.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FluidSimComponent {
  protected readonly store = inject(FluidSettingsStore);
  private readonly createSimulation = inject(FLUID_SIMULATION_FACTORY);
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  private readonly attempt = signal(0);
  /** A new request, and so a new canvas, per backend choice and restart. */
  protected readonly canvasRequests = computed<readonly CanvasRequest[]>(() => {
    this.store.backend();
    return [{ attempt: this.attempt() }];
  });

  protected readonly status = signal<Status>('starting');
  protected readonly problem = signal('');
  protected readonly backendKind = signal<FluidBackendKind | null>(null);
  protected readonly backendName = computed(() => {
    const kind = this.backendKind();
    return kind ? backendLabel(kind) : '…';
  });
  protected readonly unsupportedText = computed(() => {
    const backend = this.store.backend();
    return backend === 'auto'
      ? 'This browser runs neither WebGPU nor WebGL2 with float textures.'
      : `${backendLabel(backend)} does not run in this browser: pick another backend under Quality.`;
  });
  protected readonly framesPerSecond = signal(0);
  protected readonly paused = signal(false);
  protected readonly copied = signal(false);
  protected readonly canFullscreen =
    globalThis.document?.fullscreenEnabled ?? false;

  private readonly onScreen = signal(true);
  private readonly simulation = signal<FluidSimulationHandle | null>(null);
  private copiedTimer?: ReturnType<typeof setTimeout>;

  public constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => clearTimeout(this.copiedTimer));
    afterRenderEffect((onCleanup) => {
      const canvas = this.canvas()?.nativeElement;
      if (!canvas) {
        return;
      }
      let current = true;
      let detachInput: (() => void) | undefined;
      onCleanup(() => {
        current = false;
        detachInput?.();
        untracked(this.simulation)?.destroy();
        this.simulation.set(null);
      });
      untracked(() =>
        this.start(
          canvas,
          () => current,
          (detach) => (detachInput = detach)
        )
      );
    });
    // tracks the simulation too: a change made while it started reaches it
    effect(() => this.simulation()?.updateConfig(this.store.config()));
    effect(() => {
      const simulation = this.simulation();
      if (!simulation) {
        return;
      }
      if (this.onScreen() && !this.paused()) {
        simulation.start();
      } else {
        simulation.stop();
        this.framesPerSecond.set(0);
      }
    });
    afterNextRender(() =>
      this.watchVisibility(this.stage().nativeElement, destroyRef)
    );
  }

  protected togglePause(): void {
    this.paused.update((paused) => !paused);
  }

  protected randomSplats(): void {
    this.simulation()?.randomSplats(RANDOM_SPLATS);
  }

  protected restart(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  protected fullscreen(): void {
    void this.stage().nativeElement.requestFullscreen?.();
  }

  protected reset(): void {
    this.store.reset();
  }

  protected async copySettings(): Promise<void> {
    const clipboard = globalThis.navigator?.clipboard;
    if (!clipboard) {
      return;
    }
    try {
      await clipboard.writeText(this.store.configJson());
    } catch {
      // the browser refused (no permission, page not focused): nothing copied
      return;
    }
    this.copied.set(true);
    clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => this.copied.set(false), COPIED_MS);
  }

  private start(
    canvas: HTMLCanvasElement,
    isCurrent: () => boolean,
    keepDetach: (detach: () => void) => void
  ): void {
    this.status.set('starting');
    this.backendKind.set(null);
    this.framesPerSecond.set(0);
    let failed = false;
    this.createSimulation(canvas, {
      backend: this.store.backend(),
      config: this.store.config(),
      onError: (error) => {
        // an attempt the visitor already left must not cover the current one
        if (isCurrent()) {
          failed = true;
          this.fail('failed', error);
        }
      },
      onStats: (stats) =>
        this.framesPerSecond.set(Math.round(stats.framesPerSecond)),
    }).then(
      (simulation) => {
        if (!isCurrent()) {
          simulation.destroy();
          return;
        }
        keepDetach(attachPointerInput(canvas, simulation));
        simulation.randomSplats(START_SPLATS);
        this.backendKind.set(simulation.backendKind);
        // a GPU lost while starting has already reported its failure
        if (!failed) {
          this.status.set('running');
        }
        this.simulation.set(simulation);
      },
      (error: unknown) => {
        if (isCurrent()) {
          this.fail(
            error instanceof FluidUnsupportedError ? 'unsupported' : 'failed',
            error
          );
        }
      }
    );
  }

  private fail(status: Status, error: unknown): void {
    this.status.set(status);
    this.problem.set(error instanceof Error ? error.message : String(error));
  }

  /** Stops the loop while the stage is scrolled out of view. */
  private watchVisibility(stage: HTMLElement, destroyRef: DestroyRef): void {
    if (typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(([entry]) =>
      this.onScreen.set(entry?.isIntersecting ?? true)
    );
    observer.observe(stage);
    destroyRef.onDestroy(() => observer.disconnect());
  }
}
