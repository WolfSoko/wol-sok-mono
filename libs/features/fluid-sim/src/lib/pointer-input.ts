import { SplatRequest } from './splats';

/** Where a pointer is: 0–1 of the canvas, origin bottom left. */
export interface PointerSample {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  /** milliseconds, as `PointerEvent.timeStamp` */
  readonly time: number;
}

/** What the pointer input feeds. */
export interface SplatSink {
  addSplat(request: SplatRequest): void;
  /** a tap: a burst of dye at a point */
  burst(x: number, y: number, colorSeed: number): void;
}

/** A tap moves less than this share of the canvas… */
const TAP_DISTANCE = 0.01;
/** …and lasts at most this long, in milliseconds. */
const TAP_DURATION_MS = 300;
/** Pointers' colours sit this far apart on the colour loop. */
const POINTER_COLOR_SPACING = 0.381966;

interface TrackedPointer {
  readonly colorSeed: number;
  readonly downAt: PointerSample;
  last: PointerSample;
  travelled: number;
}

/**
 * Turns pointer samples into splats: every pointer on its own, so several
 * fingers stir at once, each move a splat along the movement, and a tap a
 * burst. Pure: the DOM wiring is {@link attachPointerInput}.
 */
export class PointerTracker {
  private readonly pointers = new Map<number, TrackedPointer>();
  private nextColorSeed = 0;

  public constructor(private readonly sink: SplatSink) {}

  public get activePointers(): number {
    return this.pointers.size;
  }

  public down(sample: PointerSample): void {
    this.nextColorSeed += POINTER_COLOR_SPACING;
    this.pointers.set(sample.id, {
      colorSeed: this.nextColorSeed,
      downAt: sample,
      last: sample,
      travelled: 0,
    });
  }

  public move(sample: PointerSample): void {
    const pointer = this.pointers.get(sample.id);
    if (!pointer) {
      return;
    }
    const dx = sample.x - pointer.last.x;
    const dy = sample.y - pointer.last.y;
    if (dx === 0 && dy === 0) {
      return;
    }
    pointer.travelled += Math.hypot(dx, dy);
    pointer.last = sample;
    this.sink.addSplat({
      x: sample.x,
      y: sample.y,
      dx,
      dy,
      colorSeed: pointer.colorSeed,
    });
  }

  public up(sample: PointerSample): void {
    const pointer = this.pointers.get(sample.id);
    if (!pointer) {
      return;
    }
    this.pointers.delete(sample.id);
    // a browser may lift the pointer somewhere it never reported a move to
    const travelled =
      pointer.travelled +
      Math.hypot(sample.x - pointer.last.x, sample.y - pointer.last.y);
    const isTap =
      travelled < TAP_DISTANCE &&
      sample.time - pointer.downAt.time <= TAP_DURATION_MS;
    if (isTap) {
      this.sink.burst(pointer.downAt.x, pointer.downAt.y, pointer.colorSeed);
    }
  }

  /** Forgets a pointer the browser took away, without a tap. */
  public cancel(id: number): void {
    this.pointers.delete(id);
  }
}

/** The part of a canvas the pointer input listens on. */
export type PointerSurface = Pick<
  HTMLElement,
  'addEventListener' | 'removeEventListener' | 'getBoundingClientRect'
> &
  Partial<Pick<HTMLElement, 'setPointerCapture' | 'style'>>;

/**
 * Stirs `sink` with mouse, pen and touch on `surface` (usually the
 * simulation's canvas). Returns a function that removes the listeners.
 */
export function attachPointerInput(
  surface: PointerSurface,
  sink: SplatSink
): () => void {
  const tracker = new PointerTracker(sink);
  const sample = (event: PointerEvent): PointerSample => {
    const rect = surface.getBoundingClientRect();
    return {
      id: event.pointerId,
      x: (event.clientX - rect.left) / Math.max(1, rect.width),
      y: 1 - (event.clientY - rect.top) / Math.max(1, rect.height),
      time: event.timeStamp,
    };
  };
  const onDown = (event: PointerEvent): void => {
    surface.setPointerCapture?.(event.pointerId);
    tracker.down(sample(event));
  };
  const onMove = (event: PointerEvent): void => tracker.move(sample(event));
  const onUp = (event: PointerEvent): void => tracker.up(sample(event));
  const onCancel = (event: PointerEvent): void =>
    tracker.cancel(event.pointerId);
  const listeners: readonly [string, (event: PointerEvent) => void][] = [
    ['pointerdown', onDown],
    ['pointermove', onMove],
    ['pointerup', onUp],
    ['pointercancel', onCancel],
  ];
  const previousTouchAction = surface.style?.touchAction ?? '';
  if (surface.style) {
    // the finger stirs the fluid instead of scrolling or zooming the page
    surface.style.touchAction = 'none';
  }
  for (const [type, listener] of listeners) {
    surface.addEventListener(type, listener as EventListener);
  }
  return () => {
    for (const [type, listener] of listeners) {
      surface.removeEventListener(type, listener as EventListener);
    }
    if (surface.style) {
      surface.style.touchAction = previousTouchAction;
    }
  };
}
