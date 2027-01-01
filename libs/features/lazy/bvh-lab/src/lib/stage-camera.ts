import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import {
  Box,
  CAMERA_VIEWS,
  orbit,
  OrbitCamera,
  RayPick,
  zoom,
} from '@wolsok/feat-shared-bvh-lab';
import { CameraFlight } from './camera-flight';
import { RayPlayer, REDUCED_MOTION } from './ray-player';

/** Finds the camera beside the ray, see `BvhLab.lookAtRay`. */
export type LookAtRay = (
  box: Box | null,
  current: OrbitCamera | null
) => Promise<OrbitCamera | null>;

/**
 * The camera of the stage: moved by hand, and while a ray is followed by
 * itself, to the side of the ray and close to the box of each step.
 */
@Injectable()
export class StageCamera {
  private readonly player = inject(RayPlayer);
  private readonly state = signal<OrbitCamera>(CAMERA_VIEWS[0].camera);
  public readonly camera = this.state.asReadonly();

  private readonly flight = new CameraFlight(
    () => untracked(this.state),
    (camera) => this.state.set(camera),
    inject(REDUCED_MOTION)
  );
  /** where the camera stood when the ray was picked */
  private home: OrbitCamera | null = null;
  /** the pick the camera already stands beside */
  private seen: RayPick | null = null;
  private look: LookAtRay | null = null;
  private looking = false;
  private lookAgain = false;

  /** The box to be close to; null for all of the ray. */
  private readonly box = computed<Box | null>(() => {
    const walks = this.player.progress();
    const leading = walks.find(({ finished }) => !finished);
    return leading ? leading.steps[leading.index].node : null;
  });

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.flight.stop());
    effect(() => {
      const ray = this.player.ray();
      const ready = this.player.progress().length > 0;
      if (!ray) {
        untracked(() => this.leave());
        return;
      }
      if (this.player.stayClose()) {
        this.box();
      } else if (this.seen === ray.pick) {
        return;
      }
      if (ready) {
        untracked(() => void this.follow());
      }
    });
  }

  public connect(look: LookAtRay): void {
    this.look = look;
  }

  /** Remembers the view to come back to; the next ray keeps the first one. */
  public rememberHome(): void {
    this.home ??= untracked(this.state);
  }

  public turn(yaw: number, pitch: number): void {
    this.byHand((camera) => orbit(camera, yaw, pitch));
  }

  public zoom(factor: number): void {
    this.byHand((camera) => zoom(camera, factor));
  }

  public show(camera: OrbitCamera): void {
    this.byHand(() => camera);
  }

  private byHand(change: (camera: OrbitCamera) => OrbitCamera): void {
    this.flight.stop();
    if (untracked(this.player.ray)) {
      // who moves the camera wants to look somewhere else
      this.player.stayClose.set(false);
    }
    this.state.update(change);
  }

  private leave(): void {
    this.seen = null;
    const { home } = this;
    if (home) {
      this.home = null;
      this.flight.to(home);
    }
  }

  /** One question at a time; steps that go by meanwhile are skipped. */
  private async follow(): Promise<void> {
    if (this.looking) {
      this.lookAgain = true;
      return;
    }
    this.looking = true;
    try {
      do {
        this.lookAgain = false;
        const pick = this.player.ray()?.pick ?? null;
        const first = this.seen !== pick;
        const close = this.player.stayClose();
        const camera =
          (await this.look?.(
            close ? this.box() : null,
            first ? null : this.state()
          )) ?? null;
        // closed, picked anew or moved by hand in the meantime
        const wanted =
          pick !== null &&
          this.player.ray()?.pick === pick &&
          (first || this.player.stayClose());
        if (camera && wanted) {
          this.seen = pick;
          this.flight.to(camera);
        }
      } while (this.lookAgain);
    } finally {
      this.looking = false;
    }
  }
}
