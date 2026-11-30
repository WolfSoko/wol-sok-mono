import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  type MediaPlayback,
  setPageHidden,
  stubMediaPlayback,
} from '../../testing/media-stubs';
import { I18nService } from '../i18n/i18n.service';
import { GameSettingsService } from '../settings.service';
import { INTRO_TITLE_FROM_MS } from './film-catalog';
import {
  FILM_LEAVE_MS,
  FILM_PAUSE_GRACE_MS,
  FilmPlayerComponent,
} from './film-player.component';
import {
  FILM_LENGTH_UNKNOWN_MS,
  FILM_OVERRUN_MS,
  FILM_SKIP_GUARD_MS,
  FILM_START_TIMEOUT_MS,
  type FilmEnding,
  FilmScreen,
} from './film-screen';

describe('FilmPlayerComponent', () => {
  let fixture: ComponentFixture<FilmPlayerComponent>;
  let host: HTMLElement;
  let screen: FilmScreen;
  let playback: MediaPlayback;
  let endings: FilmEnding[];

  beforeEach(() => {
    localStorage.clear();
    playback = stubMediaPlayback();
    TestBed.configureTestingModule({ providers: [FilmScreen] });
    screen = TestBed.inject(FilmScreen);
    fixture = TestBed.createComponent(FilmPlayerComponent);
    host = fixture.nativeElement;
    endings = [];
  });

  afterEach(() => {
    // Before jsdom's own methods are back: a stage that goes lets go of
    // its film.
    fixture.destroy();
    playback.restore();
  });

  /** Asks for a film and renders it; resolves once `play()` was answered. */
  async function show(
    id: 'intro' | 'tutorial' | 'victory' = 'intro'
  ): Promise<HTMLVideoElement> {
    void screen.play(id).then((ending) => endings.push(ending));
    await fixture.whenStable();
    const video = host.querySelector('video');
    if (video === null) {
      throw new Error('no film on the screen');
    }
    return video;
  }

  /** Lets the film's promise resolve and the screen render what follows. */
  async function settled(): Promise<FilmEnding[]> {
    await fixture.whenStable();
    return endings;
  }

  it('renders nothing while no film shows', async () => {
    await fixture.whenStable();

    expect(host.children).toHaveLength(0);
  });

  it('plays the film inline, from its file and over its poster', async () => {
    const video = await show('intro');

    expect(video.getAttribute('src')).toContain('/videos/title-dish.mp4');
    expect(video.getAttribute('poster')).toContain('/videos/title-dish.jpg');
    expect(video.hasAttribute('playsinline')).toBe(true);
    expect(video.hasAttribute('controls')).toBe(false);
    expect(playback.play).toHaveBeenCalledTimes(1);
  });

  it('says what it is to a screen reader, in the game’s language', async () => {
    TestBed.inject(I18nService).setLanguage('de');

    await show('tutorial');

    const film = host.querySelector('.film');
    expect(film?.getAttribute('role')).toBe('dialog');
    expect(film?.getAttribute('aria-modal')).toBe('true');
    expect(film?.getAttribute('aria-label')).toBe('Bewegen und fressen');
    expect(film?.getAttribute('aria-description')).toContain('Fadenkreuz');
  });

  it('shows the tutorial’s line over its picture, and none over the others', async () => {
    await show('tutorial');
    expect(host.querySelector('.caption')?.textContent).toContain(
      'Steer the crosshair over the food'
    );

    screen.close();
    await show('victory');

    expect(host.querySelector('.caption')).toBeNull();
  });

  describe('the game’s name over the intro', () => {
    /** The picture's clock reaches `seconds`, as the browser reports it. */
    async function playedTo(
      video: HTMLVideoElement,
      seconds: number
    ): Promise<void> {
      Object.defineProperty(video, 'currentTime', {
        value: seconds,
        configurable: true,
      });
      video.dispatchEvent(new Event('timeupdate'));
      await fixture.whenStable();
    }

    function title(): HTMLElement | null {
      return host.querySelector<HTMLElement>('.film-title');
    }

    /** The title's moment on the picture's clock, in s. */
    const TITLE_AT_S = INTRO_TITLE_FROM_MS / 1_000;

    it('is laid out with the picture but hidden until the dish has settled', async () => {
      const video = await show('intro');

      expect(title()?.classList).not.toContain('shown');
      await playedTo(video, TITLE_AT_S - 0.1);

      expect(title()?.classList).not.toContain('shown');
    });

    it('shows once the picture’s own clock reaches its moment, and stays', async () => {
      const video = await show('intro');

      await playedTo(video, TITLE_AT_S);
      expect(title()?.classList).toContain('shown');
      await playedTo(video, TITLE_AT_S + 1.5);

      expect(title()?.classList).toContain('shown');
    });

    it('reads “Bacteria Wars” and is not read out: the film’s dialog has its name', async () => {
      await show('intro');

      expect(title()?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'Bacteria Wars'
      );
      expect(title()?.getAttribute('aria-hidden')).toBe('true');
    });

    it('starts hidden again for the next film, from its first frame on', async () => {
      await playedTo(await show('intro'), TITLE_AT_S + 1);
      screen.close();
      await fixture.whenStable();

      // Gone with the film: the intro played again from "How to play"
      // must not bring its title up shown, to fade out once a focus or
      // layout read has styled it. Read off the component: jsdom styles
      // nothing, and the class is right again within the same render, so
      // the DOM below cannot tell the moment between.
      // The film's leave fade (250 ms) ends before the title's (600 ms)
      // would show, so it is not checked.
      const player = fixture.componentInstance as unknown as {
        titleShown: () => boolean;
      };
      expect(player.titleShown()).toBe(false);

      await show('intro');

      expect(title()?.classList).not.toContain('shown');
    });

    it('is over no other film', async () => {
      const video = await show('tutorial');

      await playedTo(video, TITLE_AT_S + 1);

      expect(title()).toBeNull();
    });
  });

  describe('the focus', () => {
    let layout: jest.SpyInstance;

    // The CDK's focus trap takes only what has a size, and jsdom lays
    // nothing out.
    beforeEach(() => {
      layout = jest
        .spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
        .mockReturnValue(1);
    });

    afterEach(() => layout.mockRestore());

    it('goes to a visible way to skip', async () => {
      await show();

      const skip = host.querySelector<HTMLButtonElement>('button.skip');
      expect(skip?.textContent).toContain('Skip');
      expect(document.activeElement).toBe(skip);
    });

    it('returns to the control that had it once the film is gone', async () => {
      const start = document.createElement('button');
      document.body.append(start);
      start.focus();
      await show();
      expect(document.activeElement).not.toBe(start);

      screen.close();
      await fixture.whenStable();

      expect(document.activeElement).toBe(start);
      start.remove();
    });
  });

  describe('with sound', () => {
    it('plays as loud as the device’s settings say', async () => {
      const settings = TestBed.inject(GameSettingsService);
      settings.set('musicVolume', 50);
      settings.set('effectsVolume', 20);

      const video = await show();

      expect(video.muted).toBe(false);
      expect(video.volume).toBe(0.25);
    });

    it('plays muted with the game’s sound switched off', async () => {
      TestBed.inject(GameSettingsService).set('sound', false);

      const video = await show();

      expect(video.muted).toBe(true);
      expect(playback.play).toHaveBeenCalledTimes(1);
    });

    it('follows the sound switch while the film plays', async () => {
      const video = await show();

      TestBed.inject(GameSettingsService).set('sound', false);
      await fixture.whenStable();

      expect(video.muted).toBe(true);
    });

    it('plays without its sound where the browser refuses it, rather than not at all', async () => {
      playback.refuseSound();

      const video = await show();

      expect(playback.play).toHaveBeenCalledTimes(2);
      expect(video.muted).toBe(true);
      expect(screen.showing()?.id).toBe('intro');
      expect(await settled()).toEqual([]);
    });

    it('stays muted then, whatever the volume is set to meanwhile', async () => {
      playback.refuseSound();
      const video = await show();

      TestBed.inject(GameSettingsService).set('musicVolume', 30);
      await fixture.whenStable();

      expect(video.muted).toBe(true);
    });

    it('asks for the sound again with the next film', async () => {
      playback.refuseSound();
      await show('intro');
      screen.close();
      playback.restore();
      playback = stubMediaPlayback();

      const video = await show('tutorial');

      expect(video.muted).toBe(false);
    });
  });

  describe('how a film ends', () => {
    it('tells the screen once the picture runs', async () => {
      const started = jest.spyOn(screen, 'reportStarted');
      const video = await show();
      expect(started).not.toHaveBeenCalled();

      video.dispatchEvent(new Event('playing'));

      expect(started).toHaveBeenCalledWith(screen.showing());
    });

    /**
     * The picture plays off the page's thread: where the page is too busy
     * to hear of it in time, the screen asks how far the picture is.
     */
    describe('when its events are late', () => {
      beforeEach(() => jest.useFakeTimers({ doNotFake: ['queueMicrotask'] }));
      afterEach(() => jest.useRealTimers());

      /** Shows a film whose picture is as far as told, with no event yet. */
      async function showAt(
        picture: Partial<
          Pick<HTMLVideoElement, 'currentTime' | 'paused' | 'ended'>
        >
      ): Promise<void> {
        void screen.play('intro').then((ending) => endings.push(ending));
        fixture.detectChanges();
        await Promise.resolve();
        const video = host.querySelector('video');
        for (const [property, value] of Object.entries(picture)) {
          Object.defineProperty(video, property, { value });
        }
      }

      /** The film's time to start runs out. */
      async function startIsDue(): Promise<void> {
        jest.advanceTimersByTime(FILM_START_TIMEOUT_MS);
        await Promise.resolve();
      }

      it('keeps a film whose picture runs', async () => {
        await showAt({ currentTime: 1.6, paused: false });

        await startIsDue();

        expect(endings).toEqual([]);
        expect(screen.showing()?.id).toBe('intro');
      });

      it('fails a film whose picture has not moved', async () => {
        await showAt({ currentTime: 0, paused: false });

        await startIsDue();

        expect(endings).toEqual(['failed']);
      });

      it('fails a film whose picture stands still again', async () => {
        await showAt({ currentTime: 1.6, paused: true });

        await startIsDue();

        expect(endings).toEqual(['failed']);
      });

      it('takes a film that played to its end as watched', async () => {
        await showAt({ currentTime: 5, paused: true, ended: true });

        await startIsDue();

        expect(endings).toEqual(['watched']);
      });
    });

    /** The screen gives a running film its length and a margin. */
    describe('how long it may run', () => {
      beforeEach(() => jest.useFakeTimers({ doNotFake: ['queueMicrotask'] }));
      afterEach(() => jest.useRealTimers());

      /** Shows a film whose picture runs and says how long it is. */
      async function runs(duration: number): Promise<void> {
        void screen.play('intro').then((ending) => endings.push(ending));
        fixture.detectChanges();
        await Promise.resolve();
        const video = host.querySelector('video');
        Object.defineProperty(video, 'duration', { value: duration });
        video?.dispatchEvent(new Event('playing'));
      }

      /** That much time passes for the film. */
      async function after(ms: number): Promise<FilmEnding[]> {
        jest.advanceTimersByTime(ms);
        await Promise.resolve();
        return endings;
      }

      it('is told by the picture: its length, in seconds there', async () => {
        await runs(13.3);

        expect(await after(13_300 + FILM_OVERRUN_MS - 1)).toEqual([]);
        expect(await after(1)).toEqual(['failed']);
      });

      it.each([Number.NaN, Number.POSITIVE_INFINITY])(
        'is the time of a film of unknown length while the picture says %s',
        async (duration) => {
          await runs(duration);

          expect(
            await after(FILM_LENGTH_UNKNOWN_MS + FILM_OVERRUN_MS - 1)
          ).toEqual([]);
          expect(await after(1)).toEqual(['failed']);
        }
      );
    });

    /**
     * A film that was not seen to its end by the player's choice is asked
     * for again; the rest of its file is not worth the visitor's data now.
     */
    describe('what it still loads', () => {
      beforeEach(() => jest.useFakeTimers({ doNotFake: ['queueMicrotask'] }));
      afterEach(() => jest.useRealTimers());

      /** Shows a film and waits out the moment a tap does not count yet. */
      async function shown(
        id: 'intro' | 'tutorial' = 'intro'
      ): Promise<HTMLVideoElement> {
        void screen.play(id).then((ending) => endings.push(ending));
        fixture.detectChanges();
        await Promise.resolve();
        jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);
        const video = host.querySelector('video');
        if (video === null) {
          throw new Error('no film on the screen');
        }
        return video;
      }

      /** The film has faded from the screen. */
      function faded(): void {
        fixture.detectChanges();
        jest.advanceTimersByTime(FILM_LEAVE_MS);
      }

      it.each(['failed', 'closed'] as const)(
        'is let go of once a film that %s has faded, not while it fades',
        async (ending) => {
          const video = await shown();
          const film = screen.showing();

          if (film !== null) {
            screen.finish(film, ending);
          }
          fixture.detectChanges();
          jest.advanceTimersByTime(FILM_LEAVE_MS - 1);

          // Still its picture: the fade must not show it jump or go dark.
          expect(playback.load).not.toHaveBeenCalled();
          expect(video.hasAttribute('src')).toBe(true);

          jest.advanceTimersByTime(1);

          expect(video.hasAttribute('src')).toBe(false);
          expect(playback.load).toHaveBeenCalledTimes(1);
          // Its first frame stays, should anything still show it.
          expect(video.hasAttribute('poster')).toBe(true);
        }
      );

      it.each(['watched', 'skipped'] as const)(
        'loads on after a film the player %s: the browser keeps it for the next time',
        async (ending) => {
          const video = await shown();
          const film = screen.showing();

          if (film !== null) {
            screen.finish(film, ending);
          }
          faded();

          expect(playback.load).not.toHaveBeenCalled();
          expect(video.hasAttribute('src')).toBe(true);
        }
      );

      it('leaves the next film alone that plays in the same picture by then', async () => {
        const video = await shown('intro');

        // A film closed and the next one asked for before the stage
        // rendered: the picture stays and takes the next film's file.
        screen.close();
        void screen.play('tutorial');
        fixture.detectChanges();
        await Promise.resolve();
        jest.advanceTimersByTime(FILM_LEAVE_MS);

        expect(host.querySelector('video')).toBe(video);
        expect(video.getAttribute('src')).toContain('/videos/feeding.mp4');
        expect(playback.load).not.toHaveBeenCalled();
      });

      it('is let go of at once when the stage goes with a film on it', async () => {
        const video = await shown();

        fixture.destroy();

        expect(video.hasAttribute('src')).toBe(false);
        expect(playback.load).toHaveBeenCalledTimes(1);

        jest.advanceTimersByTime(FILM_LEAVE_MS);

        expect(playback.load).toHaveBeenCalledTimes(1);
      });
    });

    it('ends by itself, as watched, when the film is over', async () => {
      const video = await show();

      video.dispatchEvent(new Event('ended'));

      expect(await settled()).toEqual(['watched']);
      expect(host.querySelector('.film')).toBeNull();
    });

    it('fails open when the file is missing or cannot be decoded', async () => {
      const video = await show();

      video.dispatchEvent(new Event('error'));

      expect(await settled()).toEqual(['failed']);
      expect(host.querySelector('.film')).toBeNull();
    });

    it('fails open when the browser cannot play the film at all', async () => {
      playback.failWith('NotSupportedError');

      await show().catch(() => undefined);

      expect(await settled()).toEqual(['failed']);
      expect(playback.play).toHaveBeenCalledTimes(1);
    });

    it('fails open when the browser refuses even a muted film', async () => {
      playback.failWith('NotAllowedError');

      await show().catch(() => undefined);

      expect(await settled()).toEqual(['failed']);
      expect(playback.play).toHaveBeenCalledTimes(2);
    });

    describe('skipped', () => {
      beforeEach(() => jest.useFakeTimers({ doNotFake: ['queueMicrotask'] }));
      afterEach(() => jest.useRealTimers());

      /** Shows a film and waits out the moment a tap does not count yet. */
      async function shown(): Promise<HTMLVideoElement> {
        void screen.play('victory').then((ending) => endings.push(ending));
        fixture.detectChanges();
        await Promise.resolve();
        jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);
        const video = host.querySelector('video');
        if (video === null) {
          throw new Error('no film on the screen');
        }
        return video;
      }

      it('skips on its button', async () => {
        await shown();

        host.querySelector<HTMLButtonElement>('button.skip')?.click();
        await Promise.resolve();

        expect(endings).toEqual(['skipped']);
      });

      it('skips on a tap anywhere on the picture', async () => {
        const video = await shown();

        video.click();
        await Promise.resolve();

        expect(endings).toEqual(['skipped']);
      });

      it('stops the picture as it leaves, so its sound does not play on', async () => {
        const video = await shown();
        playback.pause.mockClear();

        video.click();
        fixture.detectChanges();
        await Promise.resolve();

        expect(playback.pause).toHaveBeenCalledTimes(1);
      });

      it('keeps the second tap of a double tap from what lay under the film', async () => {
        const video = await shown();

        video.click();
        fixture.detectChanges();

        expect(host.querySelector('video')).toBeNull();
        expect(host.querySelector('.shield')).not.toBeNull();

        jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);
        fixture.detectChanges();

        expect(host.querySelector('.shield')).toBeNull();
      });

      it('puts no shield over a match that took the screen from the film', async () => {
        await shown();

        screen.close();
        fixture.detectChanges();

        expect(host.querySelector('.shield')).toBeNull();
      });
    });

    /**
     * A film has no control to start it again: paused by the browser, it
     * would stand still until its deadline.
     */
    describe('paused by someone else', () => {
      beforeEach(() => jest.useFakeTimers({ doNotFake: ['queueMicrotask'] }));
      afterEach(() => {
        jest.useRealTimers();
        setPageHidden(false);
      });

      /** Shows a film whose picture runs. */
      async function running(): Promise<HTMLVideoElement> {
        void screen.play('victory').then((ending) => endings.push(ending));
        fixture.detectChanges();
        await Promise.resolve();
        const video = host.querySelector('video');
        if (video === null) {
          throw new Error('no film on the screen');
        }
        stand(video, false);
        video.dispatchEvent(new Event('playing'));
        playback.play.mockClear();
        playback.pause.mockClear();
        return video;
      }

      /** The picture stands still, or runs, as the browser tells it. */
      function stand(video: HTMLVideoElement, paused: boolean): void {
        Object.defineProperty(video, 'paused', {
          value: paused,
          configurable: true,
        });
        if (paused) {
          video.dispatchEvent(new Event('pause'));
        }
      }

      /** The moment an unexplained pause is given runs out. */
      async function graceOver(): Promise<void> {
        jest.advanceTimersByTime(FILM_PAUSE_GRACE_MS);
        await Promise.resolve();
      }

      it('holds the film while the page is hidden and plays on once it is back', async () => {
        await running();

        setPageHidden(true);

        expect(playback.pause).toHaveBeenCalledTimes(1);
        expect(playback.play).not.toHaveBeenCalled();

        setPageHidden(false);
        await graceOver();

        expect(playback.play).toHaveBeenCalledTimes(1);
        expect(screen.showing()?.id).toBe('victory');
        expect(endings).toEqual([]);
      });

      it('plays on after the browser paused it on the way to the background, before it said so', async () => {
        const video = await running();

        // As a phone does: the picture stops first, the page hears of
        // being hidden a moment later.
        stand(video, true);
        setPageHidden(true);
        await graceOver();

        expect(screen.showing()?.id).toBe('victory');

        setPageHidden(false);
        await graceOver();

        expect(playback.play).toHaveBeenCalledTimes(1);
        expect(endings).toEqual([]);
      });

      it('gives the screen back when the film cannot play on, even muted', async () => {
        await running();
        setPageHidden(true);
        playback.failWith('NotAllowedError');

        setPageHidden(false);
        await graceOver();
        await Promise.resolve();

        expect(endings).toEqual(['failed']);
      });

      it('gives the screen back, as closed, after a pause on a page still to be seen', async () => {
        const video = await running();

        // A call, headphones pulled, a media key.
        stand(video, true);
        jest.advanceTimersByTime(FILM_PAUSE_GRACE_MS - 1);
        expect(screen.showing()).not.toBeNull();
        await graceOver();

        expect(endings).toEqual(['closed']);
        expect(playback.play).not.toHaveBeenCalled();
      });

      it('leaves a pause before the picture ever ran to the start’s deadline: a refused start, as it fails', async () => {
        // As WebKit does when it cannot play the file: the picture is
        // paused before - or without - its error.
        void screen.play('victory').then((ending) => endings.push(ending));
        fixture.detectChanges();
        await Promise.resolve();
        const video = host.querySelector('video');
        if (video === null) {
          throw new Error('no film on the screen');
        }

        stand(video, true);
        await graceOver();

        expect(endings).toEqual([]);
        expect(screen.showing()?.id).toBe('victory');

        jest.advanceTimersByTime(FILM_START_TIMEOUT_MS);
        await Promise.resolve();

        expect(endings).toEqual(['failed']);
      });

      it('lets a picture that went on by itself play', async () => {
        const video = await running();

        stand(video, true);
        stand(video, false);
        await graceOver();

        expect(endings).toEqual([]);
      });

      it('takes the pause at the film’s end for what it is', async () => {
        const video = await running();
        Object.defineProperty(video, 'ended', { value: true });

        stand(video, true);
        video.dispatchEvent(new Event('ended'));
        await graceOver();

        expect(endings).toEqual(['watched']);
      });

      it('takes its own pause, as a skipped film leaves, for what it is', async () => {
        const video = await running();
        jest.advanceTimersByTime(FILM_SKIP_GUARD_MS);

        video.click();
        fixture.detectChanges();
        stand(video, true);
        await graceOver();

        expect(endings).toEqual(['skipped']);
      });

      it('does not start a film that comes up on a hidden page until it is looked at', async () => {
        setPageHidden(true);
        void screen.play('intro').then((ending) => endings.push(ending));
        fixture.detectChanges();
        await Promise.resolve();

        expect(playback.play).not.toHaveBeenCalled();

        setPageHidden(false);

        expect(playback.play).toHaveBeenCalledTimes(1);
      });
    });
  });

  it('lets the screen fail every film once it is gone from the stage', async () => {
    fixture.destroy();

    await expect(screen.play('intro')).resolves.toBe('failed');
  });
});
