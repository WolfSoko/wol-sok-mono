/** What the pointer, the wheel and the keys ask of the camera. */
export interface OrbitTarget {
  /** radians around and above */
  turn(yaw: number, pitch: number): void;
  /** below 1 comes closer */
  zoom(factor: number): void;
  /** a place on the stage, 0–1 from the top left, or null when it left */
  point(place: { readonly x: number; readonly y: number } | null): void;
  /** a click or tap that was no drag, at the same kind of place */
  pick(place: { readonly x: number; readonly y: number }): void;
}

/** A press that moves no further than this is a click; fingers are less steady. */
const CLICK_REACH = { mouse: 5, touch: 12 };
const RADIANS_PER_PIXEL = 0.006;
const KEY_TURN = 0.08;
const KEY_ZOOM = 1.1;
const ZOOM_PER_WHEEL_PIXEL = 0.0015;
/** browsers that count the wheel in lines scroll about this far per line */
const PIXELS_PER_LINE = 16;

const KEYS: Readonly<Record<string, (target: OrbitTarget) => void>> = {
  ArrowLeft: (target) => target.turn(-KEY_TURN, 0),
  ArrowRight: (target) => target.turn(KEY_TURN, 0),
  ArrowUp: (target) => target.turn(0, KEY_TURN),
  ArrowDown: (target) => target.turn(0, -KEY_TURN),
  '+': (target) => target.zoom(1 / KEY_ZOOM),
  '-': (target) => target.zoom(KEY_ZOOM),
};

interface Place {
  readonly x: number;
  readonly y: number;
}

/** Drag to turn, wheel or two fingers to zoom, arrow keys for both. */
export function attachOrbitInput(
  stage: HTMLElement,
  target: OrbitTarget
): () => void {
  const pointers = new Map<number, Place>();
  /** the press that may still become a click; null once it is a drag */
  let click: Place | null = null;
  const listeners = new AbortController();
  const { signal } = listeners;

  const fingerDistance = (): number => {
    const [a, b] = [...pointers.values()];
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  stage.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0) {
        // the other mouse buttons belong to the browser
        return;
      }
      // a button needs its click, the divider its own drag
      if (
        event.target instanceof Element &&
        event.target.closest('button, [role="slider"]')
      ) {
        return;
      }
      const place = { x: event.clientX, y: event.clientY };
      pointers.set(event.pointerId, place);
      click = pointers.size === 1 ? place : null;
      // a finger cannot hover, so a tap asks too
      target.point(placeOn(stage, place));
      stage.setPointerCapture?.(event.pointerId);
    },
    { signal }
  );
  stage.addEventListener(
    'pointermove',
    (event) => {
      const before = pointers.get(event.pointerId);
      const now = { x: event.clientX, y: event.clientY };
      if (!before) {
        target.point(placeOn(stage, now));
        return;
      }
      if (click) {
        const reach =
          event.pointerType === 'touch' ? CLICK_REACH.touch : CLICK_REACH.mouse;
        if (Math.hypot(now.x - click.x, now.y - click.y) <= reach) {
          return;
        }
        click = null;
      }
      const apart = fingerDistance();
      pointers.set(event.pointerId, now);
      if (pointers.size > 1) {
        const closer = fingerDistance();
        if (apart > 0 && closer > 0) {
          target.zoom(apart / closer);
        }
        return;
      }
      target.turn(
        (before.x - now.x) * RADIANS_PER_PIXEL,
        (now.y - before.y) * RADIANS_PER_PIXEL
      );
    },
    { signal }
  );
  const release = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    click = null;
  };
  stage.addEventListener(
    'pointerup',
    (event) => {
      if (click && pointers.has(event.pointerId)) {
        target.pick(placeOn(stage, click));
      }
      release(event);
    },
    { signal }
  );
  stage.addEventListener('pointercancel', release, { signal });
  stage.addEventListener(
    'pointerleave',
    (event) => {
      // a lifted finger leaves too; its numbers stay to be read
      if (event.pointerType !== 'touch') {
        target.point(null);
      }
    },
    { signal }
  );
  stage.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const pixels =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? event.deltaY * PIXELS_PER_LINE
          : event.deltaY;
      target.zoom(Math.exp(pixels * ZOOM_PER_WHEEL_PIXEL));
    },
    { signal, passive: false }
  );
  stage.addEventListener(
    'keydown',
    (event) => {
      const act = KEYS[event.key];
      if (act && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        act(target);
      }
    },
    { signal }
  );
  return () => listeners.abort();
}

function placeOn(stage: HTMLElement, { x, y }: Place): Place {
  const box = stage.getBoundingClientRect();
  return { x: (x - box.left) / box.width, y: (y - box.top) / box.height };
}
