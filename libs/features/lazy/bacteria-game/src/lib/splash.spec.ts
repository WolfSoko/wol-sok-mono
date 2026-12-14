import {
  dismissSplash,
  endLogoPage,
  hideSplash,
  LOGO_PAGE_CLASS,
  LOGO_PAGE_HOLD_MS,
  placeSplash,
  showLogoPage,
  SPLASH_FADE_MS,
  SPLASH_HIDDEN_CLASS,
  SPLASH_ID,
} from './splash';
import { FILM_SKIP_GUARD_MS } from './films/skip-keys';

describe('the loading screen', () => {
  let splash: HTMLElement;

  beforeEach(() => {
    jest.useFakeTimers();
    splash = document.createElement('div');
    splash.id = SPLASH_ID;
    document.body.append(splash);
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    splash.remove();
    jest.useRealTimers();
  });

  function shown(): boolean {
    return (
      document.getElementById(SPLASH_ID) !== null &&
      !splash.classList.contains(SPLASH_HIDDEN_CLASS)
    );
  }

  function press(key: string, type = 'keydown'): KeyboardEvent {
    const event = new KeyboardEvent(type, {
      key,
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(event);
    return event;
  }

  /** Shows the logo page; tells whether it has gone. */
  function logoPage(): () => boolean {
    let gone = false;
    void showLogoPage(document).then(() => (gone = true));
    return () => gone;
  }

  describe('dismissSplash', () => {
    it('fades it out, then takes it away', () => {
      dismissSplash(document);

      expect(splash.classList).toContain(SPLASH_HIDDEN_CLASS);
      expect(document.getElementById(SPLASH_ID)).not.toBeNull();
      jest.advanceTimersByTime(SPLASH_FADE_MS);
      expect(document.getElementById(SPLASH_ID)).toBeNull();
    });

    it('does nothing without one', () => {
      splash.remove();

      expect(() => dismissSplash(document)).not.toThrow();
    });
  });

  it('has no logo page to end while none shows', () => {
    expect(endLogoPage()).toBe(false);
    expect(splash.classList).not.toContain(SPLASH_HIDDEN_CLASS);
  });

  describe('hideSplash', () => {
    it('fades it out and keeps it for the logo page', () => {
      hideSplash(document);
      jest.runAllTimers();

      expect(splash.classList).toContain(SPLASH_HIDDEN_CLASS);
      expect(document.getElementById(SPLASH_ID)).toBe(splash);
    });
  });

  describe('placeSplash', () => {
    let stage: HTMLElement;

    beforeEach(() => {
      stage = document.createElement('div');
      document.body.append(stage);
    });

    afterEach(() => {
      Reflect.deleteProperty(document, 'fullscreenElement');
      stage.remove();
    });

    function showOnScreen(element: Element | null): void {
      Object.defineProperty(document, 'fullscreenElement', {
        value: element,
        configurable: true,
      });
    }

    it('moves it into the element the browser shows on the screen, still shown', () => {
      showOnScreen(stage);

      placeSplash(document);

      expect(splash.parentElement).toBe(stage);
      expect(shown()).toBe(true);
    });

    it('lays it out after a move, so a fade that follows runs', () => {
      showOnScreen(stage);
      const layout = jest.spyOn(splash, 'getBoundingClientRect');

      placeSplash(document);

      expect(layout).toHaveBeenCalledTimes(1);
    });

    it('leaves it alone where it is already', () => {
      showOnScreen(stage);
      placeSplash(document);
      const layout = jest.spyOn(splash, 'getBoundingClientRect');

      placeSplash(document);

      expect(splash.parentElement).toBe(stage);
      expect(layout).not.toHaveBeenCalled();
    });

    it('stays in the page while nothing is on the screen', () => {
      const layout = jest.spyOn(splash, 'getBoundingClientRect');

      placeSplash(document);

      expect(splash.parentElement).toBe(document.body);
      expect(layout).not.toHaveBeenCalled();
    });

    it('goes back into the page once the browser lets go of the screen', () => {
      showOnScreen(stage);
      placeSplash(document);
      showOnScreen(null);

      placeSplash(document);

      expect(splash.parentElement).toBe(document.body);
      expect(shown()).toBe(true);
    });

    it('does nothing on a page without a loading screen', () => {
      splash.remove();
      showOnScreen(stage);

      expect(() => placeSplash(document)).not.toThrow();
      expect(stage.childElementCount).toBe(0);
    });
  });

  describe('showLogoPage', () => {
    beforeEach(() => hideSplash(document));

    it('brings it back as the logo page, without its loading bar', () => {
      logoPage();

      expect(shown()).toBe(true);
      expect(splash.classList).toContain(LOGO_PAGE_CLASS);
    });

    it('holds it, then fades it out into the menu and takes it away', async () => {
      const gone = logoPage();

      jest.advanceTimersByTime(SPLASH_FADE_MS + LOGO_PAGE_HOLD_MS - 1);
      await Promise.resolve();
      expect(shown()).toBe(true);
      expect(gone()).toBe(false);

      jest.advanceTimersByTime(1);
      await Promise.resolve();
      expect(shown()).toBe(false);
      expect(gone()).toBe(true);
      jest.advanceTimersByTime(SPLASH_FADE_MS);
      expect(document.getElementById(SPLASH_ID)).toBeNull();
    });

    it.each(['Escape', 'Enter', ' '])(
      'goes at once on %p, which reaches nothing else',
      async (key) => {
        const gone = logoPage();
        const behind = jest.fn();
        document.addEventListener('keydown', behind);
        jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);

        const event = press(key);
        await Promise.resolve();

        expect(shown()).toBe(false);
        expect(gone()).toBe(true);
        expect(event.defaultPrevented).toBe(true);
        expect(behind).not.toHaveBeenCalled();
        document.removeEventListener('keydown', behind);
      }
    );

    it('keeps the release of the key that took it away from the menu', () => {
      logoPage();
      jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);
      press(' ');
      const behind = jest.fn();
      document.addEventListener('keyup', behind);

      const release = press(' ', 'keyup');
      const next = press(' ', 'keyup');

      expect(release.defaultPrevented).toBe(true);
      expect(behind).toHaveBeenCalledTimes(1);
      expect(next.defaultPrevented).toBe(false);
      document.removeEventListener('keyup', behind);
    });

    it('lets the next release through once a key was pressed anew: the last one never came', () => {
      logoPage();
      jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);
      press(' ');

      press('a');

      expect(press(' ', 'keyup').defaultPrevented).toBe(false);
    });

    it('goes at once on a tap', async () => {
      const gone = logoPage();
      jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);

      splash.click();
      await Promise.resolve();

      expect(shown()).toBe(false);
      expect(gone()).toBe(true);
    });

    it('stays for a tap or key right after it came: the double tap that skipped the film', async () => {
      const gone = logoPage();
      const behind = jest.fn();
      document.addEventListener('keydown', behind);

      jest.advanceTimersByTime(FILM_SKIP_GUARD_MS - 1);
      splash.click();
      const event = press('Enter');
      await Promise.resolve();

      expect(shown()).toBe(true);
      expect(gone()).toBe(false);
      // Still not the menu's.
      expect(event.defaultPrevented).toBe(true);
      expect(behind).not.toHaveBeenCalled();
      document.removeEventListener('keydown', behind);
    });

    it('holds every other key back from the game, and stays', () => {
      logoPage();
      jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);
      const behind = jest.fn();
      document.addEventListener('keydown', behind);
      document.addEventListener('keyup', behind);

      press('f');
      press('f', 'keyup');

      expect(behind).not.toHaveBeenCalled();
      expect(shown()).toBe(true);
      document.removeEventListener('keydown', behind);
      document.removeEventListener('keyup', behind);
    });

    it('keeps the browser’s own action of a key that does not act on the page: a reload', () => {
      logoPage();

      expect(press('F5').defaultPrevented).toBe(false);
      expect(press('Tab').defaultPrevented).toBe(true);
    });

    it('lets a shortcut through', () => {
      logoPage();
      jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);
      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });

      document.body.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(shown()).toBe(true);
    });

    it.each<[string, () => void]>([
      ['removed: the app’s fallback, a page of its own', () => splash.remove()],
      ['faded out: the game opening anew', () => dismissSplash(document)],
    ])('lets go of the keys at once once it was %s', async (_, takeAway) => {
      const gone = logoPage();

      takeAway();
      const event = press('Enter');
      await Promise.resolve();

      expect(event.defaultPrevented).toBe(false);
      expect(gone()).toBe(true);
    });

    it('lets keys through once it has gone', () => {
      logoPage();
      jest.advanceTimersByTime(SPLASH_FADE_MS + LOGO_PAGE_HOLD_MS);

      expect(press('Enter').defaultPrevented).toBe(false);
    });

    describe('while the browser shows the stage on the screen', () => {
      let stage: HTMLElement;

      beforeEach(() => {
        stage = document.createElement('div');
        document.body.append(stage);
        Object.defineProperty(document, 'fullscreenElement', {
          value: stage,
          configurable: true,
        });
      });

      afterEach(() => {
        Reflect.deleteProperty(document, 'fullscreenElement');
        stage.remove();
      });

      it('shows inside the stage: nothing outside it is seen above it', () => {
        logoPage();

        expect(splash.parentElement).toBe(stage);
        expect(shown()).toBe(true);
      });

      it('is taken away from there all the same', () => {
        logoPage();

        jest.advanceTimersByTime(SPLASH_FADE_MS + LOGO_PAGE_HOLD_MS);
        jest.advanceTimersByTime(SPLASH_FADE_MS);

        expect(document.getElementById(SPLASH_ID)).toBeNull();
      });
    });

    it('stays where it is while no stage is on the screen', () => {
      logoPage();

      expect(splash.parentElement).toBe(document.body);
    });

    it('goes at once when the game takes the screen, and says it showed', async () => {
      const gone = logoPage();

      expect(endLogoPage()).toBe(true);
      await Promise.resolve();

      expect(shown()).toBe(false);
      expect(gone()).toBe(true);
      expect(press('Enter').defaultPrevented).toBe(false);
      expect(endLogoPage()).toBe(false);
    });

    it('resolves at once without a loading screen', async () => {
      splash.remove();

      const gone = logoPage();
      await Promise.resolve();

      expect(gone()).toBe(true);
    });
  });
});
