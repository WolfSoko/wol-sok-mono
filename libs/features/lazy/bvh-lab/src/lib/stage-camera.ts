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

/** Gets it out of what it was turned into, see `BvhLab.leaveTheWall`. */
export type LeaveTheWall = (camera: OrbitCamera) => Promise<OrbitCamera | null>;

/** How long a move by hand rests before the camera is checked. */
const HAND_REST_MS = 150;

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
  /** where the camera stood when the first ray was picked */
  private home: OrbitCamera | null = null;
  /** where it is flying back to after a ray was closed */
  private returning: OrbitCamera | null = null;
  /** counts the moves by hand */
  private handMoves = 0;
  private makeRoom?: ReturnType<typeof setTimeout>;
  /** the pick the camera already stands beside */
  private seen: RayPick | null = null;
  private look: LookAtRay | null = null;
  private leaveTheWall: LeaveTheWall | null = null;
  private looking = false;
  private lookAgain = false;

  /** The box to be close to; null for all of the ray. */
  private readonly box = computed<Box | null>(() => {
    const walks = this.player.progress();
    const leading = walks.find(({ finished }) => !finished);
    return leading ? leading.steps[leading.index].node : null;
  });

  public constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.flight.stop();
      clearTimeout(this.makeRoom);
    });
    effect(() => {
      const ray = this.player.ray();
      const ready = this.player.progress().length > 0;
      if (!ray) {
        untracked(() => this.leave());
        return;
      }
      // a click while it flies home means the view it was flying to
      this.home ??= this.returning ?? untracked(this.state);
      this.returning = null;
      if (ray.pick !== this.seen) {
        // the camera is about to leave for the new ray anyway
        clearTimeout(this.makeRoom);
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

  public connect(look: LookAtRay, leaveTheWall: LeaveTheWall): void {
    this.look = look;
    this.leaveTheWall = leaveTheWall;
  }

  public turn(yaw: number, pitch: number): void {
    this.byHand((camera) => orbit(camera, yaw, pitch));
  }

  public zoom(factor: number): void {
    this.byHand((camera) => zoom(camera, factor));
  }

  /** One of the views to choose from, which needs no check. */
  public show(camera: OrbitCamera): void {
    this.byHand(() => camera);
    clearTimeout(this.makeRoom);
  }

  private byHand(change: (camera: OrbitCamera) => OrbitCamera): void {
    this.flight.stop();
    this.returning = null;
    this.handMoves++;
    this.state.update(change);
    if (untracked(this.player.ray)) {
      // who moves the camera wants to look somewhere else
      this.player.release();
      clearTimeout(this.makeRoom);
      this.makeRoom = setTimeout(() => void this.checkTheWall(), HAND_REST_MS);
    }
  }

  /** So near to the boxes a turn easily ends inside something. */
  private async checkTheWall(): Promise<void> {
    const camera = this.state();
    const free = await this.leaveTheWall?.(camera);
    if (free && this.state() === camera && this.player.ray()) {
      this.flight.to(free);
    }
  }

  private leave(): void {
    this.seen = null;
    clearTimeout(this.makeRoom);
    const { home } = this;
    if (home) {
      this.home = null;
      this.returning = home;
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
        if (pick === null || (!first && !this.player.stayClose())) {
          // closed, or moved by hand since this was asked for
          return;
        }
        const close = this.player.stayClose();
        const moves = this.handMoves;
        const camera =
          (await this.look?.(
            close ? this.box() : null,
            first ? null : this.state()
          )) ?? null;
        // closed, picked anew or moved by hand in the meantime
        const wanted =
          pick !== null &&
          this.player.ray()?.pick === pick &&
          this.handMoves === moves;
        this.seen = pick;
        if (camera && wanted) {
          this.flight.to(camera);
        }
      } while (this.lookAgain);
    } finally {
      this.looking = false;
    }
  }
}
