import { TestBed } from '@angular/core/testing';
import { GAME_SITE_URL } from '@wolsok/feat-shared-bacteria-engine';
import { keyEvent } from '../../testing/fullscreen-stubs';
import { GAME_SUPPORT_OPTIONS } from '../../testing/game-support-options';
import { GAME_SUPPORT } from '../support/game-support';
import { FILMS } from './film-catalog';
import {
  FILM_DEADLINE_STEP_MS,
  FILM_OVERRUN_MS,
  FILM_SKIP_GUARD_MS,
  FILM_START_TIMEOUT_MS,
  type FilmEnded,
  type FilmEnding,
  type FilmProgress,
  FilmScreen,
  type FilmShowing,
} from './film-screen';

describe('FilmScreen', () => {
  let screen: FilmScreen;

  beforeEach(() => {
    jest.useFakeTimers();
    TestBed.configureTestingModule({ providers: [FilmScreen] });
    screen = TestBed.inject(FilmScreen);
  });

  afterEach(() => jest.useRealTimers());

  /** Asks for a film with a player on the stage, and collects how it ends. */
  function play(id: 'intro' | 'tutorial' | 'victory' = 'tutorial'): {
    showing: FilmShowing;
    endings: FilmEnding[];
  } {
    screen.attach();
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

  it('fails the film on the screen once its player leaves the stage', async () => {
    const detach = screen.attach();
    const endings: FilmEnding[] = [];
    void screen.play('intro').then((ending) => endings.push(ending));

    detach();

    expect(await settled(endings)).toEqual(['failed']);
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

    jest.advanceTimersByTime(FILMS.victory.lengthMs + FILM_OVERRUN_MS - 1);
    expect(screen.showing()).toBe(showing);
    jest.advanceTimersByTime(1);

    expect(await settled(endings)).toEqual(['failed']);
  });

  /**
   * The picture plays off the page's thread: on a busy page its events
   * reach the screen after the deadline's timer, which asks the player.
   */
  describe('when the player’s word is late', () => {
    let progress: FilmProgress;

    /** Asks for a film on a stage whose player tells how far it is. */
    function playAsked(id: 'intro' | 'victory'): FilmEnding[] {
      screen.attach(() => progress);
      const endings: FilmEnding[] = [];
      void screen.play(id).then((ending) => endings.push(ending));
      return endings;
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

      jest.advanceTimersByTime(FILMS.victory.lengthMs + FILM_OVERRUN_MS - 1);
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

      jest.advanceTimersByTime(FILMS.intro.lengthMs + FILM_OVERRUN_MS);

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
    jest.advanceTimersByTime(FILMS.tutorial.lengthMs);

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

  it('closes whatever film shows as skipped, also right after it came up', async () => {
    const { endings } = play();

    screen.close();

    expect(await settled(endings)).toEqual(['skipped']);
    expect(screen.showing()).toBeNull();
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

  it('fails the film on the screen when the stage goes', async () => {
    const { endings } = play();

    TestBed.resetTestingModule();

    expect(await settled(endings)).toEqual(['failed']);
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
