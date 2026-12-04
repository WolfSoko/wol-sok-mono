import { TestBed } from '@angular/core/testing';
import {
  settle,
  stubActivation,
  stubFullscreen,
  StubStage,
  stubStage,
  stubTouch,
} from '../../testing/fullscreen-stubs';
import { StageFullscreen } from './stage-fullscreen';

describe('StageFullscreen', () => {
  let fullscreen: StageFullscreen;

  /**
   * Creates the service over a stage whose fullscreen request the browser
   * grants or refuses, and returns that stage. Unless told otherwise, the
   * page runs on a touch device and so opens fullscreen.
   */
  function create(granted = false, touch = true): StubStage {
    stubTouch(touch);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [StageFullscreen] });
    fullscreen = TestBed.inject(StageFullscreen);
    const arena = stubStage(granted);
    fullscreen.bind(() => arena as unknown as HTMLElement);
    return arena;
  }

  beforeEach(() => {
    stubFullscreen(null);
    stubActivation(false);
  });

  describe('entering the page', () => {
    it('opens fullscreen on a touch device', () => {
      create();

      expect(fullscreen.fullscreen()).toBe(true);
    });

    it('opens embedded in the page on a desktop', () => {
      create(false, false);

      expect(fullscreen.fullscreen()).toBe(false);
    });

    it('fills the viewport below what is above the embedded stage', () => {
      create(false, false);
      fullscreen.bind(
        () =>
          ({
            getBoundingClientRect: () => ({ top: 64.4 }),
          }) as unknown as HTMLElement
      );

      fullscreen.measureStageTop();

      expect(fullscreen.stageTop()).toBe(64);
    });

    it('does not waste the native request on a page opened without a gesture', () => {
      const arena = create();

      fullscreen.open();

      expect(arena.requestFullscreen).not.toHaveBeenCalled();
    });

    it('spends the gesture of the navigation that opened the page', () => {
      const arena = create(true);
      stubActivation(true);

      fullscreen.open();

      expect(arena.requestFullscreen).toHaveBeenCalledTimes(1);
    });

    it('asks again with the next gesture once the browser refused', async () => {
      const arena = create();
      fullscreen.requestNative();
      await settle();

      fullscreen.requestNative();

      expect(arena.requestFullscreen).toHaveBeenCalledTimes(2);
    });

    it('stops asking once the browser granted it', async () => {
      const arena = create(true);
      fullscreen.requestNative();
      await settle();

      fullscreen.requestNative();

      expect(arena.requestFullscreen).toHaveBeenCalledTimes(1);
    });

    it('does not ask at all without the API, as on an iPhone', () => {
      create();
      Object.defineProperty(document, 'fullscreenEnabled', {
        value: undefined,
        configurable: true,
      });

      expect(() => fullscreen.requestNative()).not.toThrow();
      expect(fullscreen.fullscreen()).toBe(true);
    });
  });

  describe('following the page layout', () => {
    /** A `ResizeObserver` that reports a change when the test says so. */
    class FakeResizeObserver {
      public static last: FakeResizeObserver | undefined;
      public readonly observed: Element[] = [];
      public disconnected = false;

      constructor(private readonly callback: () => void) {
        FakeResizeObserver.last = this;
      }

      public observe(target: Element): void {
        this.observed.push(target);
      }

      public disconnect(): void {
        this.disconnected = true;
      }

      public resize(): void {
        this.callback();
      }
    }

    let top: number;
    let page: HTMLElement;
    let outlet: HTMLElement;

    /**
     * Opens the embedded stage, which starts `top` pixels down the page,
     * inside a router outlet's host inside the page.
     */
    function openAt(start: number): void {
      top = start;
      create(false, false);
      page = document.createElement('main');
      outlet = document.createElement('section');
      page.append(outlet);
      document.body.append(page);
      fullscreen.bind(
        () =>
          ({
            getBoundingClientRect: () => ({ top }),
            parentElement: outlet,
          }) as unknown as HTMLElement
      );
      fullscreen.open();
    }

    afterEach(() => {
      page.remove();
      delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
      FakeResizeObserver.last = undefined;
    });

    describe('with a ResizeObserver', () => {
      beforeEach(() => {
        Object.assign(globalThis, { ResizeObserver: FakeResizeObserver });
      });

      it('watches every ancestor of the stage, up to the root', () => {
        openAt(0);

        expect(FakeResizeObserver.last?.observed).toEqual([
          outlet,
          page,
          document.body,
          document.documentElement,
        ]);
      });

      it('measures again once an ancestor resizes', () => {
        openAt(64);

        top = 128;
        FakeResizeObserver.last?.resize();

        expect(fullscreen.stageTop()).toBe(128);
      });

      it('stops watching as the stage goes', () => {
        openAt(0);

        fullscreen.release();

        expect(FakeResizeObserver.last?.disconnected).toBe(true);
      });
    });

    it('measures again once the page that was left is gone (#3366)', async () => {
      // The router renders the game while the old page is still above it.
      const oldPage = document.createElement('article');
      document.body.append(oldPage);
      openAt(3202);
      expect(fullscreen.stageTop()).toBe(3202);

      top = 0;
      oldPage.remove();
      await settle();

      expect(fullscreen.stageTop()).toBe(0);
    });

    it('stops watching the pages as the stage goes', async () => {
      openAt(64);
      fullscreen.release();

      top = 0;
      outlet.append(document.createElement('article'));
      await settle();

      expect(fullscreen.stageTop()).toBe(64);
    });

    it('measures once where the browser cannot watch the page', () => {
      const mutationObserver = globalThis.MutationObserver;
      delete (globalThis as { MutationObserver?: unknown }).MutationObserver;
      try {
        openAt(64);

        expect(fullscreen.stageTop()).toBe(64);
      } finally {
        globalThis.MutationObserver = mutationObserver;
      }
    });
  });

  describe('the fullscreen buttons', () => {
    it('toggle between the page and the whole screen', () => {
      const arena = create(false, false);

      fullscreen.set(true);
      expect(fullscreen.fullscreen()).toBe(true);
      expect(arena.requestFullscreen).toHaveBeenCalledTimes(1);

      fullscreen.set(false);
      expect(fullscreen.fullscreen()).toBe(false);
    });
  });

  describe('leaving fullscreen', () => {
    it('puts the stage back into the page and gives the screen back', () => {
      const arena = create(true);
      const exit = stubFullscreen(arena as unknown as Element);

      fullscreen.leave();

      expect(fullscreen.fullscreen()).toBe(false);
      expect(exit).toHaveBeenCalled();
    });

    it('does not pull the player back in with the next gesture', () => {
      const arena = create();
      fullscreen.leave();

      fullscreen.requestNative();

      expect(arena.requestFullscreen).not.toHaveBeenCalled();
    });

    it('gives the screen back as the stage goes', () => {
      const arena = create(true);
      const exit = stubFullscreen(arena as unknown as Element);

      fullscreen.release();

      expect(exit).toHaveBeenCalled();
    });
  });

  describe('following the browser', () => {
    /** A player inside the stage, which takes the screen for itself. */
    function playerInside(arena: StubStage): Element {
      const player = document.createElement('div');
      arena.contains = (node) => node === player;
      return player;
    }

    it('tells when the browser took the screen off the stage', () => {
      const arena = create();
      stubFullscreen(arena as unknown as Element);
      expect(fullscreen.followBrowser()).toBe(false);
      expect(fullscreen.nativeFullscreen()).toBe(true);

      stubFullscreen(null);

      expect(fullscreen.followBrowser()).toBe(true);
      expect(fullscreen.nativeFullscreen()).toBe(false);
    });

    it('lets a replay player inside the stage take the screen without changing the stage', () => {
      const arena = create();
      const player = playerInside(arena);

      stubFullscreen(player);
      expect(fullscreen.followBrowser()).toBe(false);

      expect(fullscreen.nativeFullscreen()).toBe(false);
      expect(fullscreen.fullscreen()).toBe(true);

      // The player closed while on the screen: the browser gives it back,
      // but it never was the stage's, so the layout stays.
      stubFullscreen(null);

      expect(fullscreen.followBrowser()).toBe(false);
      expect(fullscreen.fullscreen()).toBe(true);
    });

    it('follows the browser into a fullscreen granted after the layout was left', () => {
      const arena = create(true);
      fullscreen.leave();
      stubFullscreen(arena as unknown as Element);

      fullscreen.followBrowser();

      expect(fullscreen.fullscreen()).toBe(true);
    });
  });
});
