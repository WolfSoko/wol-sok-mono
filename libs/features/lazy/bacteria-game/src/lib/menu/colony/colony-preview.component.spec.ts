import { ComponentFixture, TestBed } from '@angular/core/testing';
import { stubReducedMotion } from '../../../testing/media-stubs';
import { ColonyPreviewComponent } from './colony-preview.component';

/** How long a celebration's flash runs through the colony, in ms. */
const FLARE_MS = 900;

describe('ColonyPreviewComponent', () => {
  let fixture: ComponentFixture<ColonyPreviewComponent>;
  /** The animation frames asked for and not cancelled, by id. */
  let frames: Map<number, FrameRequestCallback>;
  let nextId: number;
  /** How many frames the preview has drawn: each clears the canvas first. */
  let drawn: number;

  /**
   * A 2D canvas that draws nothing and counts the frames - the test DOM
   * has none.
   */
  function fakeContext(): CanvasRenderingContext2D {
    const gradient = { addColorStop: () => undefined };
    return new Proxy(
      {},
      {
        get: (_, name) =>
          name === 'clearRect'
            ? () => {
                drawn++;
              }
            : () => gradient,
        set: () => true,
      }
    ) as CanvasRenderingContext2D;
  }

  /** Runs the animation frames asked for so far, at `now`. */
  function frame(now: number): void {
    const due = [...frames.values()];
    frames.clear();
    for (const callback of due) {
      callback(now);
    }
  }

  function render(): void {
    fixture = TestBed.createComponent(ColonyPreviewComponent);
    fixture.componentRef.setInput('loadout', { genes: {}, weapon: null });
    fixture.componentRef.setInput('color', [80, 200, 120]);
    fixture.detectChanges();
  }

  function cover(covered: boolean): void {
    fixture.componentRef.setInput('covered', covered);
    fixture.detectChanges();
  }

  beforeEach(() => {
    frames = new Map();
    nextId = 0;
    drawn = 0;
    jest
      .spyOn(globalThis, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.set(++nextId, callback);
        return nextId;
      });
    jest
      .spyOn(globalThis, 'cancelAnimationFrame')
      .mockImplementation((id) => frames.delete(id));
    jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => fakeContext());
  });

  afterEach(() => jest.restoreAllMocks());

  it('draws the colony and keeps it moving, a frame at a time', () => {
    render();

    frame(1_000);
    frame(1_016);

    expect(drawn).toBe(2);
    expect(frames.size).toBe(1);
  });

  describe('under a film', () => {
    it('holds still: nobody sees it move', () => {
      render();
      frame(1_000);
      const before = drawn;

      cover(true);

      expect(frames.size).toBe(0);
      frame(2_000);
      expect(drawn).toBe(before);
    });

    it('shows where it is by now the moment the film leaves, and moves on', () => {
      render();
      frame(1_000);
      cover(true);
      const before = drawn;

      cover(false);

      // At once, not a frame later: the film fades over it.
      expect(drawn).toBe(before + 1);
      expect(frames.size).toBe(1);

      frame(3_000);

      expect(drawn).toBe(before + 2);
    });

    it('does not start moving where it is opened covered', () => {
      fixture = TestBed.createComponent(ColonyPreviewComponent);
      fixture.componentRef.setInput('loadout', { genes: {}, weapon: null });
      fixture.componentRef.setInput('color', [80, 200, 120]);
      fixture.componentRef.setInput('covered', true);
      fixture.detectChanges();

      expect(frames.size).toBe(0);
    });

    it('stays still where the system asks for less motion, covered or not', () => {
      const restore = stubReducedMotion(true);
      render();
      const before = drawn;

      cover(true);
      cover(false);

      expect(frames.size).toBe(0);
      expect(drawn).toBe(before);
      restore();
    });
  });

  describe('a purchase’s flash', () => {
    // The animation frames stay the spec's own.
    beforeEach(() =>
      jest.useFakeTimers({
        doNotFake: ['requestAnimationFrame', 'cancelAnimationFrame'],
      })
    );
    afterEach(() => jest.useRealTimers());

    /** Lets the flash go through the colony and tells whether it is over. */
    function flash(): () => boolean {
      let over = false;
      void fixture.componentInstance.celebrate([255, 220, 90]).then(() => {
        over = true;
      });
      return () => over;
    }

    it('is over once it has gone through the colony', async () => {
      render();
      frame(1_000);

      const over = flash();
      jest.advanceTimersByTime(FLARE_MS - 1);
      await Promise.resolve();
      expect(over()).toBe(false);

      jest.advanceTimersByTime(1);
      await Promise.resolve();

      expect(over()).toBe(true);
    });

    it('is over at once where none is played: the colony stands still', async () => {
      const restore = stubReducedMotion(true);
      render();

      const over = flash();
      await Promise.resolve();

      expect(over()).toBe(true);
      restore();
    });
  });
});
