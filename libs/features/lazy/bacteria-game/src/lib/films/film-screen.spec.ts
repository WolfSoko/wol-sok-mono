import { TestBed } from '@angular/core/testing';
import { GAME_SITE_URL } from '@wolsok/feat-shared-bacteria-engine';
import { keyEvent } from '../../testing/fullscreen-stubs';
import { GAME_SUPPORT_OPTIONS } from '../../testing/game-support-options';
import { setPageHidden, stubReducedMotion } from '../../testing/media-stubs';
import { GAME_SUPPORT } from '../support/game-support';
import {
  FILM_DEADLINE_STEP_MS,
  FILM_LENGTH_UNKNOWN_MS,
  FILM_OVERRUN_MS,
  FILM_SKIP_GUARD_MS,
  FILM_START_TIMEOUT_MS,
  type FilmEnded,
  type FilmEnding,
  type FilmProgress,
  FilmScreen,
  type FilmShowing,
} from './film-screen';

/** How long the film of these specs runs, as its picture tells. */
const LENGTH_MS = 5_000;

describe('FilmScreen', () => {
  let screen: FilmScreen;
  /** How far the stage's player says the film is. */
  let progress: FilmProgress;
  /** How long it says the film runs, null while it does not tell. */
  let lengthMs: number | null;

  beforeEach(() => {
    jest.useFakeTimers();
    progress = 'loading';
    lengthMs = LENGTH_MS;
    TestBed.configureTestingModule({ providers: [FilmScreen] });
    screen = TestBed.inject(FilmScreen);
  });

  afterEach(() => jest.useRealTimers());

  /** Asks for a film with a player on the stage, and collects how it ends. */
  function play(id: 'intro' | 'tutorial' | 'victory' = 'tutorial'): {
    showing: FilmShowing;
    endings: FilmEnding[];
  } {
    screen.attach({ progress: () => progress, lengthMs: () => lengthMs });
    const endings: FilmEnding[] = [];
    void screen.play(id).then((ending) => endings.push(ending));
    const showing = screen.showing();
    if (showing === null) {
      throw new Error('the film is not on the screen');
    }
    return { showing, endings };
  }

  /** Lets the promise of a film that ended resolve. */
  async function settled(endings: FilmEnding[]): Promise<FilmEnding[]> {
    await Promise.resolve();
    return endings;
  }

  it('shows nothing until a film is asked for', () => {
    expect(screen.showing()).toBeNull();
    expect(screen.canShow()).toBe(false);
  });

  it('can show a film once a player is on the stage, one at a time', () => {
    screen.attach();
    expect(screen.canShow()).toBe(true);

    void screen.play('intro');

    expect(screen.canShow()).toBe(false);
  });

  it('puts the film on the screen with its picture, poster and texts', () => {
    const { showing } = play('tutorial');

    expect(showing).toEqual({
      id: 'tutorial',
      video: `${GAME_SITE_URL}/videos/feeding.mp4`,
      poster: `${GAME_SITE_URL}/videos/feeding.jpg`,
      title: 'films.tutorial.title',
      about: 'films.tutorial.about',
      captioned: true,
      titleFromMs: null,
    });
  });

  it('fetches the film from the site itself on the game’s own site', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        FilmScreen,
        { provide: GAME_SUPPORT, useValue: GAME_SUPPORT_OPTIONS },
      ],
    });
    screen = TestBed.inject(FilmScreen);

    expect(play('intro').showing.video).toBe('/videos/title-dish.mp4');
  });

  it('tells that the film was watched once its player says it ended', async () => {
    const { showing, endings } = play();
    screen.reportStarted(showing);

    screen.finish(showing, 'watched');

    expect(await settled(endings)).toEqual(['watched']);
    expect(screen.showing()).toBeNull();
  });

  it('fails a film at once without a player on the stage to show it', async () => {
    const endings: FilmEnding[] = [];

    void screen.play('intro').then((ending) => endings.push(ending));

    expect(screen.showing()).toBeNull();
    expect(await settled(endings)).toEqual(['failed']);
  });

  it('closes the film on the screen once its player leaves the stage', async () => {
    const detach = screen.attach();
    const endings: FilmEnding[] = [];
    void screen.play('intro').then((ending) => endings.push(ending));

    detach();

    expect(await settled(endings)).toEqual(['closed']);
    expect(screen.showing()).toBeNull();
  });

  it('shows one film at a time: a second one fails and leaves the first', async () => {
    const first = play('intro');
    const second: FilmEnding[] = [];

    void screen.play('victory').then((ending) => second.push(ending));

    expect(await settled(second)).toEqual(['failed']);
    expect(screen.showing()).toBe(first.showing);
    expect(first.endings).toEqual([]);
  });

  it('fails a film that does not start in time', async () => {
    const { endings } = play();

    jest.advanceTimersByTime(FILM_START_TIMEOUT_MS - 1);
    expect(screen.showing()).not.toBeNull();
    jest.advanceTimersByTime(1);

    expect(await settled(endings)).toEqual(['failed']);
    expect(screen.showing()).toBeNull();
  });

  it('counts that time in short steps: a page blocked for seconds, as the game starting up is, costs the film one of them', () => {
    const { showing } = play();
    const steps = FILM_START_TIMEOUT_MS / FILM_DEADLINE_STEP_MS;

    // Each timer that fires is a moment the page's thread was free: all
    // the deadline's steps but the last, and the skip guard's one timer.
    jest.advanceTimersToNextTimer(steps);
    expect(screen.showing()).toBe(showing);
    jest.advanceTimersToNextTimer();

    expect(screen.showing()).toBeNull();
  });

  it('gives a film the time to start its caller allows', async () => {
    screen.attach();
    const endings: FilmEnding[] = [];
    void screen
      .play('intro', { startWithinMs: 1_000 })
      .then((ending) => endings.push(ending));

    jest.advanceTimersByTime(1_000);

    expect(await settled(endings)).toEqual(['failed']);
  });

  it('lets a film that started run for its length and a margin, then fails it', async () => {
    const { showing, endings } = play('victory');
    jest.advanceTimersByTime(FILM_START_TIMEOUT_MS - 1);
    screen.reportStarted(showing);

    jest.advanceTimersByTime(LENGTH_MS + FILM_OVERRUN_MS - 1);
    expect(screen.showing()).toBe(showing);
    jest.advanceTimersByTime(1);

    expect(await settled(endings)).toEqual(['failed']);
  });

  it('takes that length from the picture as it starts, whatever the film', async () => {
    lengthMs = 13_300;
    const { showing, endings } = play('intro');
    screen.reportStarted(showing);

    jest.advanceTimersByTime(13_300 + FILM_OVERRUN_MS - 1);
    expect(screen.showing()).toBe(showing);
    jest.advanceTimersByTime(1);

    expect(await settled(endings)).toEqual(['failed']);
  });

  it('gives a film whose picture does not tell its length a generous one', async () => {
    lengthMs = null;
    const { showing, endings } = play();
    screen.reportStarted(showing);

    jest.advanceTimersByTime(FILM_LENGTH_UNKNOWN_MS + FILM_OVERRUN_MS - 1);
    expect(screen.showing()).toBe(showing);
    jest.advanceTimersByTime(1);

    expect(await settled(endings)).toEqual(['failed']);
  });

  it('takes a player that tells nothing as loading, its film of unknown length', async () => {
    screen.attach();
    const endings: FilmEnding[] = [];
    void screen.play('intro').then((ending) => endings.push(ending));
    const showing = screen.showing();
    jest.advanceTimersByTime(FILM_START_TIMEOUT_MS - 1);
    if (showing !== null) {
      screen.reportStarted(showing);
    }

    jest.advanceTimersByTime(FILM_LENGTH_UNKNOWN_MS + FILM_OVERRUN_MS - 1);
    expect(screen.showing()).toBe(showing);
    jest.advanceTimersByTime(1);

    expect(await settled(endings)).toEqual(['failed']);
  });

  /**
   * The picture plays off the page's thread: on a busy page its events
   * reach the screen after the deadline's timer, which asks the player.
   */
  describe('when the player’s word is late', () => {
    /** Asks for a film on a stage whose player tells how far it is. */
    function playAsked(id: 'intro' | 'victory'): FilmEnding[] {
      return play(id).endings;
    }

    it('keeps a film whose picture runs at the deadline to start', async () => {
      progress = 'running';
      const endings = playAsked('victory');

      jest.advanceTimersByTime(FILM_START_TIMEOUT_MS);

      expect(screen.showing()?.id).toBe('victory');
      expect(await settled(endings)).toEqual([]);
    });

    it('gives that film its length and a margin from then on', async () => {
      progress = 'running';
      const endings = playAsked('victory');
      jest.advanceTimersByTime(FILM_START_TIMEOUT_MS);

      jest.advanceTimersByTime(LENGTH_MS + FILM_OVERRUN_MS - 1);
      expect(screen.showing()).not.toBeNull();
      jest.advanceTimersByTime(1);

      expect(await settled(endings)).toEqual(['failed']);
    });

    it('takes a film that played to its end by the deadline to start as watched', async () => {
      progress = 'over';
      const endings = playAsked('intro');

      jest.advanceTimersByTime(FILM_START_TIMEOUT_MS);

      expect(await settled(endings)).toEqual(['watched']);
    });

    it('takes a film that is over at the end of its time as watched', async () => {
      progress = 'running';
      const endings = playAsked('intro');
      jest.advanceTimersByTime(FILM_START_TIMEOUT_MS);
      progress = 'over';

      jest.advanceTimersByTime(LENGTH_MS + FILM_OVERRUN_MS);

      expect(await settled(endings)).toEqual(['watched']);
    });

    it('fails a film that still loads at the deadline to start', async () => {
      progress = 'loading';
      const endings = playAsked('intro');

      jest.advanceTimersByTime(FILM_START_TIMEOUT_MS);

      expect(await settled(endings)).toEqual(['failed']);
    });
  });

  it('counts the length from the first start, not from a picture that stalled and went on', () => {
    const { showing } = play('tutorial');
    screen.reportStarted(showing);
    jest.advanceTimersByTime(LENGTH_MS);

    screen.reportStarted(showing);
    jest.advanceTimersByTime(FILM_OVERRUN_MS);

    expect(screen.showing()).toBeNull();
  });

  it('skips the film on a tap', async () => {
    const { showing, endings } = play();
    jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);

    screen.skip(showing);

    expect(await settled(endings)).toEqual(['skipped']);
  });

  it('keeps the film through a tap that was on its way before it came up', () => {
    const { showing } = play();
    jest.advanceTimersByTime(FILM_SKIP_GUARD_MS - 1);

    screen.skip(showing);

    expect(screen.showing()).toBe(showing);
  });

  it('ignores the late word of a film that has left the screen', async () => {
    const first = play('intro');
    screen.finish(first.showing, 'watched');
    const second: FilmEnding[] = [];
    void screen.play('tutorial').then((ending) => second.push(ending));
    const showing = screen.showing();

    screen.finish(first.showing, 'failed');
    screen.reportStarted(first.showing);
    jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);
    screen.skip(first.showing);

    expect(screen.showing()).toBe(showing);
    expect(await settled(second)).toEqual([]);
    // Nor did the first film's start count for the second: it still has
    // to start in its own time.
    jest.advanceTimersByTime(FILM_START_TIMEOUT_MS - FILM_SKIP_GUARD_MS);
    expect(await settled(second)).toEqual(['failed']);
  });

  it('leaves no deadline of a film behind for the next one', () => {
    const first = play('intro');
    jest.advanceTimersByTime(FILM_START_TIMEOUT_MS - 1);
    screen.finish(first.showing, 'skipped');
    void screen.play('tutorial');

    jest.advanceTimersByTime(1);

    expect(screen.showing()?.id).toBe('tutorial');
  });

  it('lets the game close whatever film shows, which is no skip of the player’s', async () => {
    const { endings } = play();

    screen.close();

    expect(await settled(endings)).toEqual(['closed']);
    expect(screen.showing()).toBeNull();
  });

  describe('when the browser leaves its fullscreen', () => {
    it('skips the film: the browser took the Escape that would have', async () => {
      const { endings } = play();

      // Also right after the film came up: this is no stray tap.
      expect(screen.escape()).toBe(true);

      expect(await settled(endings)).toEqual(['skipped']);
      expect(screen.showing()).toBeNull();
    });

    it('tells that there was no film to skip', () => {
      expect(screen.escape()).toBe(false);
    });
  });

  /**
   * The second tap of a double tap, or the key still held, was meant for
   * the film: it must not reach what lay under it.
   */
  describe('right after a film', () => {
    it.each<FilmEnding>(['watched', 'skipped', 'failed'])(
      'keeps taps and keys from the game for a moment once a film %s',
      (ending) => {
        const { showing } = play();
        screen.finish(showing, ending);
        const key = keyEvent('p', document.body);

        expect(screen.settling()).toBe(true);
        expect(screen.keyDown(key)).toBe(true);

        jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);

        expect(screen.settling()).toBe(false);
        expect(screen.keyDown(key)).toBe(false);
      }
    );

    it('keeps a second Enter from pressing the control that has the focus back', () => {
      const { showing } = play();
      screen.finish(showing, 'skipped');
      const enter = keyEvent('Enter', document.body);

      expect(screen.keyDown(enter)).toBe(true);

      expect(enter.preventDefault).toHaveBeenCalled();
    });

    it('holds nothing back after a film the game closed: a match wants its keys', () => {
      play();

      screen.close();

      expect(screen.settling()).toBe(false);
      expect(screen.keyDown(keyEvent('p', document.body))).toBe(false);
    });

    it('shows the next film at once, with its own moment before a tap counts', () => {
      const first = play('intro');
      screen.finish(first.showing, 'skipped');

      const second = play('tutorial');

      expect(screen.settling()).toBe(false);
      jest.advanceTimersByTime(FILM_SKIP_GUARD_MS - 1);
      screen.skip(second.showing);
      expect(screen.showing()).toBe(second.showing);
    });

    describe('with the key that skipped it still held', () => {
      /** Skips a film with Enter and waits out the moment after it. */
      function skipWithEnter(): void {
        play();
        jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);
        screen.keyDown(keyEvent('Enter', document.body));
        jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);
      }

      it('takes its repeats, however long it is held', () => {
        skipWithEnter();
        const repeat = keyEvent('Enter', document.body, true);

        expect(screen.showing()).toBeNull();
        expect(screen.keyDown(repeat)).toBe(true);
        expect(repeat.preventDefault).toHaveBeenCalled();
      });

      it('takes its release, and gives the key back after it', () => {
        skipWithEnter();
        const release = keyEvent('Enter', document.body);

        expect(screen.keyUp(release)).toBe(true);
        expect(release.preventDefault).toHaveBeenCalled();

        expect(screen.keyUp(keyEvent('Enter', document.body))).toBe(false);
        expect(screen.keyDown(keyEvent('Enter', document.body, true))).toBe(
          false
        );
      });

      it('gives the key back once it is pressed anew, should its release never arrive', () => {
        skipWithEnter();

        expect(screen.keyDown(keyEvent('Enter', document.body))).toBe(false);
        expect(screen.keyDown(keyEvent('Enter', document.body, true))).toBe(
          false
        );
      });

      it('leaves the release of any other key to the game', () => {
        skipWithEnter();

        expect(screen.keyUp(keyEvent('p', document.body))).toBe(false);
      });
    });
  });

  /** The player holds the film while the page is hidden. */
  describe('on a hidden page', () => {
    afterEach(() => setPageHidden(false));

    it('counts no deadline: the film waits for the page to be looked at', async () => {
      const { showing, endings } = play();
      jest.advanceTimersByTime(FILM_START_TIMEOUT_MS - 1_000);
      setPageHidden(true);

      jest.advanceTimersByTime(60_000);
      expect(screen.showing()).toBe(showing);

      setPageHidden(false);
      jest.advanceTimersByTime(1_000 - 1);
      expect(screen.showing()).toBe(showing);
      jest.advanceTimersByTime(1);

      expect(await settled(endings)).toEqual(['failed']);
    });

    it('runs no timer for the film meanwhile', () => {
      play();
      jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);
      expect(jest.getTimerCount()).toBe(1);

      setPageHidden(true);

      expect(jest.getTimerCount()).toBe(0);
    });

    it('does not count the step a page ran into that was hidden before it was told', async () => {
      const { showing, endings } = play();
      jest.advanceTimersByTime(FILM_START_TIMEOUT_MS - FILM_DEADLINE_STEP_MS);
      Object.defineProperty(document, 'hidden', {
        value: true,
        configurable: true,
      });

      jest.advanceTimersByTime(60_000);
      expect(screen.showing()).toBe(showing);
      expect(jest.getTimerCount()).toBe(0);

      setPageHidden(false);
      jest.advanceTimersByTime(FILM_DEADLINE_STEP_MS);

      expect(await settled(endings)).toEqual(['failed']);
    });

    it('starts no deadline for a film that comes up there, until the page is looked at', async () => {
      setPageHidden(true);
      const { showing, endings } = play();

      jest.advanceTimersByTime(60_000);
      expect(screen.showing()).toBe(showing);

      setPageHidden(false);
      jest.advanceTimersByTime(FILM_START_TIMEOUT_MS);

      expect(await settled(endings)).toEqual(['failed']);
    });

    it('goes on with what was left of a running film’s time', async () => {
      const { showing, endings } = play();
      screen.reportStarted(showing);
      jest.advanceTimersByTime(LENGTH_MS);
      setPageHidden(true);
      jest.advanceTimersByTime(60_000);

      setPageHidden(false);
      jest.advanceTimersByTime(FILM_OVERRUN_MS - 1);
      expect(screen.showing()).toBe(showing);
      jest.advanceTimersByTime(1);

      expect(await settled(endings)).toEqual(['failed']);
    });

    it('listens to the page no longer once the stage is gone', () => {
      const removed = jest.spyOn(document, 'removeEventListener');

      TestBed.resetTestingModule();

      expect(removed).toHaveBeenCalledWith(
        'visibilitychange',
        expect.any(Function)
      );
      removed.mockRestore();
    });
  });

  describe('a film nobody asked for', () => {
    it('may start while a film would be shown', () => {
      screen.attach();

      expect(screen.canStartUnasked()).toBe(true);
    });

    it('may not without a player, or over another film', () => {
      expect(screen.canStartUnasked()).toBe(false);

      play();

      expect(screen.canStartUnasked()).toBe(false);
    });

    it('may not where the system asks for less motion - while one asked for still shows', () => {
      const restore = stubReducedMotion(true);
      screen.attach();

      expect(screen.canStartUnasked()).toBe(false);
      expect(screen.canShow()).toBe(true);
      restore();
    });
  });

  it('reports every film that left the screen, and how', () => {
    const ended: FilmEnded[] = [];
    screen.endings.subscribe((film) => ended.push(film));
    const intro = play('intro');
    screen.finish(intro.showing, 'watched');
    play('tutorial');
    jest.advanceTimersByTime(FILM_START_TIMEOUT_MS);

    expect(ended).toEqual([
      { id: 'intro', ending: 'watched' },
      { id: 'tutorial', ending: 'failed' },
    ]);
  });

  it('closes the film on the screen when the stage goes', async () => {
    const { endings } = play();

    TestBed.resetTestingModule();

    expect(await settled(endings)).toEqual(['closed']);
  });

  it('fails a film asked of a stage that is gone, at once', async () => {
    screen.attach();
    TestBed.resetTestingModule();
    const endings: FilmEnding[] = [];

    void screen.play('intro').then((ending) => endings.push(ending));

    expect(await settled(endings)).toEqual(['failed']);
    expect(screen.showing()).toBeNull();
  });

  describe('the keys', () => {
    it('leaves every key to the game while no film shows', () => {
      const escape = keyEvent('Escape', document.body);

      expect(screen.keyDown(escape)).toBe(false);
      expect(escape.preventDefault).not.toHaveBeenCalled();
    });

    it.each(['Escape', 'Enter', ' '])('skips the film on "%s"', (key) => {
      const { showing } = play();
      jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);
      const event = keyEvent(key, document.body);

      expect(screen.keyDown(event)).toBe(true);

      expect(screen.showing()).not.toBe(showing);
      // Neither a press of the button in focus nor a scroll.
      expect(event.preventDefault).toHaveBeenCalled();
    });

    it('takes any other key from the game without skipping', () => {
      const { showing } = play();
      jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);
      const event = keyEvent('p', document.body);

      expect(screen.keyDown(event)).toBe(true);

      expect(screen.showing()).toBe(showing);
      expect(event.preventDefault).not.toHaveBeenCalled();
    });

    it('does not skip on a key held since before the film', () => {
      const { showing } = play();
      jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);

      screen.keyDown(keyEvent('Enter', document.body, true));

      expect(screen.showing()).toBe(showing);
    });

    it('leaves a shortcut of the browser alone', () => {
      const { showing } = play();
      jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);
      const event = Object.assign(keyEvent('Enter', document.body), {
        altKey: true,
      });

      screen.keyDown(event);

      expect(screen.showing()).toBe(showing);
      expect(event.preventDefault).not.toHaveBeenCalled();
    });
  });
});
