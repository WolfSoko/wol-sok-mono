import { attachPointerInput, PointerTracker, SplatSink } from './pointer-input';

function recordingSink(): SplatSink & {
  splats: Parameters<SplatSink['addSplat']>[0][];
  bursts: [number, number, number][];
} {
  const splats: Parameters<SplatSink['addSplat']>[0][] = [];
  const bursts: [number, number, number][] = [];
  return {
    splats,
    bursts,
    addSplat: (request) => splats.push(request),
    burst: (x, y, seed) => bursts.push([x, y, seed]),
  };
}

describe('PointerTracker', () => {
  it('splats along a drag, pushing in its direction', () => {
    const sink = recordingSink();
    const tracker = new PointerTracker(sink);
    tracker.down({ id: 1, x: 0.5, y: 0.5, time: 0 });
    tracker.move({ id: 1, x: 0.6, y: 0.45, time: 16 });
    expect(sink.splats).toHaveLength(1);
    expect(sink.splats[0]).toMatchObject({ x: 0.6, y: 0.45 });
    expect(sink.splats[0].dx).toBeCloseTo(0.1);
    expect(sink.splats[0].dy).toBeCloseTo(-0.05);
  });

  it('ignores moves of pointers that are not down and moves without movement', () => {
    const sink = recordingSink();
    const tracker = new PointerTracker(sink);
    tracker.move({ id: 1, x: 0.2, y: 0.2, time: 0 });
    tracker.down({ id: 1, x: 0.2, y: 0.2, time: 0 });
    tracker.move({ id: 1, x: 0.2, y: 0.2, time: 10 });
    expect(sink.splats).toHaveLength(0);
  });

  it('tracks several fingers on their own, each with its colour', () => {
    const sink = recordingSink();
    const tracker = new PointerTracker(sink);
    tracker.down({ id: 1, x: 0.1, y: 0.1, time: 0 });
    tracker.down({ id: 2, x: 0.9, y: 0.9, time: 0 });
    tracker.move({ id: 1, x: 0.2, y: 0.1, time: 16 });
    tracker.move({ id: 2, x: 0.8, y: 0.9, time: 16 });
    expect(tracker.activePointers).toBe(2);
    expect(sink.splats[0].dx).toBeCloseTo(0.1);
    expect(sink.splats[1].dx).toBeCloseTo(-0.1);
    expect(sink.splats[0].colorSeed).not.toBe(sink.splats[1].colorSeed);
  });

  it('bursts on a tap, not on a drag or a long press', () => {
    const sink = recordingSink();
    const tracker = new PointerTracker(sink);
    tracker.down({ id: 1, x: 0.3, y: 0.4, time: 0 });
    tracker.up({ id: 1, x: 0.3, y: 0.4, time: 100 });
    tracker.down({ id: 2, x: 0.3, y: 0.4, time: 0 });
    tracker.move({ id: 2, x: 0.5, y: 0.4, time: 50 });
    tracker.up({ id: 2, x: 0.5, y: 0.4, time: 100 });
    tracker.down({ id: 3, x: 0.3, y: 0.4, time: 0 });
    tracker.up({ id: 3, x: 0.3, y: 0.4, time: 1000 });
    expect(sink.bursts).toHaveLength(1);
    expect(sink.bursts[0].slice(0, 2)).toEqual([0.3, 0.4]);
    expect(tracker.activePointers).toBe(0);
  });

  it('forgets a cancelled pointer without a burst', () => {
    const sink = recordingSink();
    const tracker = new PointerTracker(sink);
    tracker.down({ id: 1, x: 0.3, y: 0.4, time: 0 });
    tracker.cancel(1);
    tracker.up({ id: 1, x: 0.3, y: 0.4, time: 10 });
    expect(sink.bursts).toHaveLength(0);
  });

  it('takes a pointer lifted far from where it went down for no tap', () => {
    const sink = recordingSink();
    const tracker = new PointerTracker(sink);
    tracker.down({ id: 1, x: 0.3, y: 0.4, time: 0 });
    tracker.up({ id: 1, x: 0.7, y: 0.4, time: 100 });
    expect(sink.bursts).toHaveLength(0);
  });
});

describe('attachPointerInput', () => {
  function pointer(
    type: string,
    init: { id: number; x: number; y: number; time?: number }
  ): Event {
    const event = new Event(type);
    Object.assign(event, {
      pointerId: init.id,
      clientX: init.x,
      clientY: init.y,
    });
    Object.defineProperty(event, 'timeStamp', { value: init.time ?? 0 });
    return event;
  }

  function canvas(): HTMLCanvasElement {
    const element = document.createElement('canvas');
    element.getBoundingClientRect = () =>
      ({ left: 10, top: 20, width: 200, height: 100 }) as DOMRect;
    return element;
  }

  it('maps client pixels to fluid coordinates, origin bottom left', () => {
    const element = canvas();
    const sink = recordingSink();
    attachPointerInput(element, sink);
    element.dispatchEvent(pointer('pointerdown', { id: 7, x: 10, y: 120 }));
    element.dispatchEvent(pointer('pointermove', { id: 7, x: 110, y: 70 }));
    expect(sink.splats).toHaveLength(1);
    expect(sink.splats[0].x).toBeCloseTo(0.5);
    expect(sink.splats[0].y).toBeCloseTo(0.5);
    expect(sink.splats[0].dx).toBeCloseTo(0.5);
    expect(sink.splats[0].dy).toBeCloseTo(0.5);
  });

  it('keeps the finger from scrolling and restores the canvas when detached', () => {
    const element = canvas();
    const sink = recordingSink();
    const detach = attachPointerInput(element, sink);
    expect(element.style.touchAction).toBe('none');
    detach();
    expect(element.style.touchAction).toBe('');
    element.dispatchEvent(pointer('pointerdown', { id: 1, x: 10, y: 20 }));
    element.dispatchEvent(pointer('pointermove', { id: 1, x: 50, y: 50 }));
    expect(sink.splats).toHaveLength(0);
  });
});
