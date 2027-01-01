import { OrbitCamera } from '@wolsok/feat-shared-bvh-lab';

/** After this time two thirds of the way are done. */
const SETTLING_MS = 130;
const TURN = 2 * Math.PI;

const between = (from: number, to: number, part: number): number =>
  from + (to - from) * part;

/** The camera `part` of the way, turning the shorter way around. */
export function cameraBetween(
  from: OrbitCamera,
  to: OrbitCamera,
  part: number
): OrbitCamera {
  const turn = ((((to.yaw - from.yaw) % TURN) + 1.5 * TURN) % TURN) - TURN / 2;
  return {
    target: [
      between(from.target[0], to.target[0], part),
      between(from.target[1], to.target[1], part),
      between(from.target[2], to.target[2], part),
    ],
    yaw: from.yaw + turn * part,
    pitch: between(from.pitch, to.pitch, part),
    // in proportion, so that coming closer looks even
    distance: from.distance * (to.distance / from.distance) ** part,
  };
}

/** Close enough to end a flight, in scene units and radians. */
const ARRIVED = 2e-3;

const near = (a: OrbitCamera, b: OrbitCamera): boolean =>
  [
    a.target[0] - b.target[0],
    a.target[1] - b.target[1],
    a.target[2] - b.target[2],
    a.pitch - b.pitch,
    a.distance - b.distance,
    // whole turns apart is the same direction
    Math.sin((a.yaw - b.yaw) / 2),
  ].every((difference) => Math.abs(difference) < ARRIVED);

/**
 * Brings the camera to a goal that may move on meanwhile: every frame covers
 * a share of what is left, so a new goal never makes it start over.
 */
export class CameraFlight {
  private frame = 0;
  private goal: OrbitCamera | null = null;

  public constructor(
    private readonly read: () => OrbitCamera,
    private readonly move: (camera: OrbitCamera) => void,
    /** puts the camera there at once, for those who want no motion */
    private readonly atOnce: boolean
  ) {}

  public to(goal: OrbitCamera): void {
    if (this.atOnce) {
      this.move(goal);
      return;
    }
    const flying = this.goal !== null;
    this.goal = goal;
    if (!flying) {
      let last = performance.now();
      const step = (now: number) => {
        const part = 1 - Math.exp(-Math.max(0, now - last) / SETTLING_MS);
        last = now;
        this.step(part);
        if (this.goal) {
          this.frame = requestAnimationFrame(step);
        }
      };
      this.frame = requestAnimationFrame(step);
    }
  }

  /** Leaves the camera where it is. */
  public stop(): void {
    cancelAnimationFrame(this.frame);
    this.goal = null;
  }

  private step(part: number): void {
    const { goal } = this;
    if (goal) {
      const next = cameraBetween(this.read(), goal, part);
      const arrived = near(next, goal);
      this.goal = arrived ? null : goal;
      this.move(arrived ? goal : next);
    }
  }
}
