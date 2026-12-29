import { StageBusy } from './busy/stage-busy';
import { EnvironmentProviders, Provider, signal } from '@angular/core';
import {
  ComponentFixture,
  ComponentFixtureAutoDetect,
  TestBed,
} from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Observable, Subject } from 'rxjs';
import { type ArenaFrame, arenaTheme } from '@wolsok/feat-bacteria-rendering';
import { FakeOnlineMatch } from '../testing/fake-online-match';
import { OnlineMatchService } from './net/online-match.service';
import { recordingPainters } from '../testing/recording-painter';
import { BacteriaGameComponent } from './bacteria-game.component';
import { CampaignService } from './campaign.service';
import {
  FILM_SKIP_GUARD_MS,
  type FilmEnding,
  FilmScreen,
} from './films/film-screen';
import { IntroFilm } from './films/intro-film';
import { OnlineFlow } from './flow/online-flow';
import { I18nService } from './i18n/i18n.service';
import { MainMenuComponent } from './menu/main/main-menu.component';
import { ProfileGate } from './menu/profile/profile-gate';
import { endLogoPage, showLogoPage, SPLASH_ID } from './splash';
import { PlayInProgress } from './play-in-progress';
import { PROGRESS_STORAGE_KEY, ProgressService } from './progress.service';
import { NewGameComponent } from './menu/new-game/new-game.component';
import { GameSettingsService } from './settings.service';
import { ArenaChoice } from './arena-choice';
import { GameStateService } from './state/game-state.service';
import { GameState, GameStateStore } from './state/game.states';
import { LEVELS, levelTitle } from '@wolsok/feat-shared-bacteria-engine';
import { PlayerStore } from './state/player.store';
import { GameSoundService } from './sound/game-sound.service';
import { SETTINGS_STORAGE_KEY } from './settings.service';
import { GAME_SUPPORT } from './support/game-support';
import { provideRouter } from '@angular/router';
import { GAME_SUPPORT_OPTIONS } from '../testing/game-support-options';
import { type MediaPlayback, stubMediaPlayback } from '../testing/media-stubs';
import {
  keyEvent,
  settle,
  stubActivation,
  stubFullscreen,
  StubStage,
  stubStage,
  stubTouch,
} from '../testing/fullscreen-stubs';

describe('BacteriaGameComponent', () => {
  let fixture: ComponentFixture<BacteriaGameComponent>;
  let component: BacteriaGameComponent;
  let store: GameStateStore;

  /**
   * Creates the component with a stage whose fullscreen request the browser
   * grants or refuses, and returns that stage. The template is not rendered,
   * so the stage element is wired up by hand. Unless told otherwise, the
   * page runs on a touch device and so opens fullscreen. A test that lets
   * timers run passes `autoDetect: false`: the change detection a timer
   * would run renders the template, with the canvas jsdom cannot draw on.
   */
  function create(
    granted = false,
    touch = true,
    autoDetect = true,
    providers: (Provider | EnvironmentProviders)[] = []
  ) {
    stubTouch(touch);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [BacteriaGameComponent, NoopAnimationsModule],
      providers: [
        { provide: ComponentFixtureAutoDetect, useValue: autoDetect },
        ...providers,
      ],
    });
    store = TestBed.inject(GameStateStore);
    fixture = TestBed.createComponent(BacteriaGameComponent);
    component = fixture.componentInstance;
    const arena = stubStage(granted);
    (component as unknown as { stageRef: unknown }).stageRef = {
      nativeElement: arena,
    };
    return arena;
  }

  function startMatch(mode: 'two-players' | 'vs-computer'): PlayerStore {
    const service = TestBed.inject(GameStateService);
    service.setArenaSize(320, 140);
    service.setMode(mode);
    service.start();
    return TestBed.inject(PlayerStore);
  }

  beforeEach(() => {
    localStorage.clear();
    stubFullscreen(null);
    stubActivation(false);
  });

  /** Stores a win on a level, as an earlier visit would have. */
  function storeWin(levelId: string): void {
    localStorage.setItem(
      PROGRESS_STORAGE_KEY,
      JSON.stringify({ medals: { [levelId]: { easy: 'bronze' } } })
    );
  }

  /**
   * Lets a test render the stage's template. jsdom has no `ResizeObserver`
   * and draws on no canvas: the canvases get a context of null, which they
   * take; the test provides the arena's painters (`recordingPainters`).
   */
  function stubRendering(): void {
    let getContext: jest.SpyInstance;

    beforeEach(() => {
      Object.assign(globalThis, {
        ResizeObserver: class {
          observe(): void {}
          unobserve(): void {}
          disconnect(): void {}
        },
      });
      getContext = jest
        .spyOn(HTMLCanvasElement.prototype, 'getContext')
        .mockImplementation(() => null);
    });

    afterEach(() => {
      getContext.mockRestore();
      delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    });
  }

  describe('a match in progress', () => {
    stubRendering();

    /** Renders the stage, as the game shows it. */
    async function createRendered(): Promise<PlayInProgress> {
      create(false, true, true, [recordingPainters()]);
      await fixture.whenStable();
      return TestBed.inject(PlayInProgress);
    }

    it('holds the page while a match is on, paused too, so no update reloads it', async () => {
      const play = await createRendered();
      expect(play.active()).toBe(false);

      startMatch('vs-computer');
      await fixture.whenStable();
      expect(play.active()).toBe(true);

      store.update({ currentState: GameState.PAUSED });
      await fixture.whenStable();
      expect(play.active()).toBe(true);

      store.update({ currentState: GameState.START });
      await fixture.whenStable();
      expect(play.active()).toBe(false);
    });

    it('lets go as the stage goes', async () => {
      const play = await createRendered();
      startMatch('vs-computer');
      await fixture.whenStable();
      expect(play.active()).toBe(true);

      fixture.destroy();
      expect(play.active()).toBe(false);
    });
  });

  describe('online play', () => {
    it('has the seat before the flow starts the match of the matchmaking', () => {
      // Heard the other way round, the flow would start a local match.
      const online = new FakeOnlineMatch();
      create(false, false, false, [
        { provide: OnlineMatchService, useValue: online },
      ]);

      online.connect(0, true);

      expect(online.startMatch).toHaveBeenCalledTimes(1);
      expect(store.snapshot().online?.seat).toBe(0);
    });

    it('is connected before the game is reset and the flow starts', () => {
      const connect = jest.spyOn(GameStateService.prototype, 'playOnline');
      const reset = jest.spyOn(GameStateService.prototype, 'reset');
      const flow = jest.spyOn(OnlineFlow.prototype, 'start');

      create(false, false, false);

      const [connected, wasReset, flowed] = [connect, reset, flow].map(
        (spy) => spy.mock.invocationCallOrder[0]
      );
      jest.restoreAllMocks();
      expect(connected).toBeLessThan(wasReset);
      expect(connected).toBeLessThan(flowed);
    });
  });

  describe('entering the page', () => {
    it('opens embedded in the page on a desktop, on the main menu', () => {
      const arena = create(false, false);

      expect(component['stageFullscreen'].fullscreen()).toBe(false);
      expect(component['flow'].panel()).toBe('menu');
      expect(component['flow'].screenOpen()).toBe(true);

      component['flow'].startGame();
      expect(arena.requestFullscreen).not.toHaveBeenCalled();
    });

    it('asks again with the next gesture once the browser refused', async () => {
      const arena = create();
      component['stageFullscreen'].requestNative();
      await settle();

      component['flow'].togglePause();

      expect(arena.requestFullscreen).toHaveBeenCalledTimes(2);
    });

    it('stops asking once the browser granted it', async () => {
      const arena = create(true);
      component['stageFullscreen'].requestNative();
      await settle();

      component['flow'].togglePause();

      expect(arena.requestFullscreen).toHaveBeenCalledTimes(1);
    });
  });

  describe('while the player profile loads', () => {
    const ready = signal(false);
    let splash: HTMLElement;

    beforeEach(() => {
      ready.set(false);
      splash = document.createElement('div');
      splash.id = SPLASH_ID;
      document.body.append(splash);
    });

    afterEach(() => splash.remove());
    stubRendering();

    function createWithGate(): void {
      create(false, true, true, [
        recordingPainters(),
        { provide: ProfileGate, useValue: { ready, known: ready } },
      ]);
    }

    it('keeps the loading screen until the profile is known', async () => {
      createWithGate();
      await fixture.whenStable();
      expect(splash.classList).not.toContain('done');

      ready.set(true);
      await fixture.whenStable();

      expect(splash.classList).toContain('done');
    });

    it('leaves it to the game’s opening: a film that opens the game covers the menu first, the logo page follows', async () => {
      createWithGate();
      let opened = (): void => undefined;
      const opening = jest
        .spyOn(fixture.debugElement.injector.get(IntroFilm), 'opening')
        .mockReturnValue(new Promise<void>((resolve) => (opened = resolve)));
      await fixture.whenStable();
      expect(opening).not.toHaveBeenCalled();

      ready.set(true);
      await fixture.whenStable();

      expect(opening).toHaveBeenCalledTimes(1);
      expect(splash.classList).not.toContain('done');

      opened();
      await fixture.whenStable();

      // The opening took it away, or kept it: the stage does neither.
      expect(splash.classList).not.toContain('done');
      expect(opening).toHaveBeenCalledTimes(1);
    });

    it('keeps the loading screen over the stage the browser shows on the screen, until the profile is known', async () => {
      createWithGate();
      await fixture.whenStable();
      const stage = document.createElement('div');
      document.body.append(stage);

      stubFullscreen(stage);
      component['onFullscreenChange']();

      expect(splash.parentElement).toBe(stage);
      expect(splash.classList).not.toContain('done');

      stubFullscreen(null);
      component['onFullscreenChange']();

      expect(splash.parentElement).toBe(document.body);
      stage.remove();
    });

    it('holds the menu back behind the profile curtain', async () => {
      createWithGate();
      await fixture.whenStable();
      const host: HTMLElement = fixture.nativeElement;

      expect(
        host.querySelector(
          '.screens feat-lazy-bac-game-profile-curtain .content.pending feat-lazy-bac-game-main-menu'
        )
      ).not.toBeNull();
    });
  });

  describe('the films', () => {
    let playback: MediaPlayback;

    stubRendering();
    beforeEach(() => {
      playback = stubMediaPlayback();
      // The intro opens the game; these tests play their own films.
      localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({ introFilm: false })
      );
    });
    afterEach(() => playback.restore());

    /** Renders the stage with its film player, and gives back its screen. */
    async function createWithFilms(
      providers: (Provider | EnvironmentProviders)[] = []
    ): Promise<FilmScreen> {
      create(false, true, true, [recordingPainters(), ...providers]);
      await fixture.whenStable();
      return component['films'];
    }

    function film(): HTMLVideoElement | null {
      return (fixture.nativeElement as HTMLElement).querySelector(
        '.stage feat-lazy-bac-game-film-player video'
      );
    }

    it('silences the game’s music while a film plays, and brings it back after', async () => {
      const films = await createWithFilms();
      const setMusic = jest.spyOn(TestBed.inject(GameSoundService), 'setMusic');

      void films.play('victory');
      await fixture.whenStable();

      expect(film()).not.toBeNull();
      expect(setMusic).toHaveBeenLastCalledWith(null, expect.any(Number));

      film()?.dispatchEvent(new Event('ended'));
      await fixture.whenStable();

      expect(setMusic).toHaveBeenLastCalledWith('menu', expect.any(Number));
    });

    it('stills the main menu under a film, and lets it move again after', async () => {
      const films = await createWithFilms();
      const menu = fixture.debugElement.query(By.directive(MainMenuComponent))
        .componentInstance as MainMenuComponent;
      expect(menu.covered()).toBe(false);

      void films.play('victory');
      await fixture.whenStable();

      expect(menu.covered()).toBe(true);

      film()?.dispatchEvent(new Event('ended'));
      await fixture.whenStable();

      expect(menu.covered()).toBe(false);
    });

    it('brings the music back after a film that failed, too', async () => {
      const films = await createWithFilms();
      const setMusic = jest.spyOn(TestBed.inject(GameSoundService), 'setMusic');
      void films.play('intro');
      await fixture.whenStable();

      film()?.dispatchEvent(new Event('error'));
      await fixture.whenStable();

      expect(setMusic).toHaveBeenLastCalledWith('menu', expect.any(Number));
    });

    it('gives a film the keys: Escape skips it and backs out of no screen', async () => {
      const films = await createWithFilms();
      component['flow'].show('help');
      void films.play('tutorial');
      await new Promise((resolve) => setTimeout(resolve, FILM_SKIP_GUARD_MS));

      component.onKeyDown(keyEvent('Escape', document.body));

      expect(films.showing()).toBeNull();
      expect(component['flow'].screen()).toBe('help');

      // A second Escape right after it was still meant for the film.
      component.onKeyDown(keyEvent('Escape', document.body));
      expect(component['flow'].screen()).toBe('help');

      await new Promise((resolve) => setTimeout(resolve, FILM_SKIP_GUARD_MS));
      component.onKeyDown(keyEvent('Escape', document.body));

      expect(component['flow'].screen()).toBe('menu');
    });

    it('keeps the release of the key that skipped a film from the game', async () => {
      const films = await createWithFilms();
      const released = jest.spyOn(
        TestBed.inject(GameStateService),
        'removeKeyPress'
      );
      void films.play('tutorial');
      await new Promise((resolve) => setTimeout(resolve, FILM_SKIP_GUARD_MS));
      component.onKeyDown(keyEvent('Enter', document.body));
      const release = keyEvent('Enter', document.body);

      component.onKeyUp(release);

      expect(released).not.toHaveBeenCalled();
      expect(release.preventDefault).toHaveBeenCalled();

      component.onKeyUp(keyEvent('Enter', document.body));

      expect(released).toHaveBeenCalledTimes(1);
    });

    it('lets a match that starts by itself take the screen from a film', async () => {
      const films = await createWithFilms();
      void films.play('victory');
      await fixture.whenStable();

      startMatch('vs-computer');
      await fixture.whenStable();

      expect(films.showing()).toBeNull();
      expect(film()).toBeNull();
    });

    describe('with the logo page after the intro', () => {
      let splash: HTMLElement;

      beforeEach(() => {
        splash = document.createElement('div');
        splash.id = SPLASH_ID;
        document.body.append(splash);
      });

      afterEach(() => {
        endLogoPage();
        splash.remove();
      });

      it('takes it away as the stage goes: it must not hold the keys over the next page', async () => {
        await createWithFilms();
        void showLogoPage(document);

        fixture.destroy();

        expect(splash.classList).toContain('done');
        expect(endLogoPage()).toBe(false);
      });

      it('lets a match that starts by itself take the screen from it', async () => {
        await createWithFilms();
        void showLogoPage(document);

        startMatch('vs-computer');
        await fixture.whenStable();

        expect(splash.classList).toContain('done');
      });
    });

    describe('the intro', () => {
      const ready = signal(false);
      let splash: HTMLElement;

      beforeEach(() => {
        localStorage.removeItem(SETTINGS_STORAGE_KEY);
        ready.set(false);
        splash = document.createElement('div');
        splash.id = SPLASH_ID;
        document.body.append(splash);
      });

      afterEach(() => {
        // The intro's end brings the logo page; it must not outlive the test.
        endLogoPage();
        splash.remove();
      });

      it('opens with the intro, the loading screen going once the film covers the menu', async () => {
        // The site's footer, shown with the support options, links to its
        // legal pages.
        await createWithFilms([
          provideRouter([]),
          { provide: ProfileGate, useValue: { ready, known: ready } },
          { provide: GAME_SUPPORT, useValue: GAME_SUPPORT_OPTIONS },
        ]);

        await fixture.whenStable();
        expect(splash.classList).not.toContain('done');

        ready.set(true);
        await fixture.whenStable();

        expect(film()?.getAttribute('src')).toBe('/videos/title-dish.mp4');
        expect(splash.classList).toContain('done');

        film()?.dispatchEvent(new Event('ended'));
        await fixture.whenStable();

        expect(film()).toBeNull();
        expect(component['flow'].panel()).toBe('menu');
      });
    });
  });

  describe('leaving fullscreen', () => {
    it('does not pull the player back in with the next gesture', () => {
      const arena = create();
      component['stageFullscreen'].leave();

      component['flow'].togglePause();

      expect(arena.requestFullscreen).not.toHaveBeenCalled();
    });

    /**
     * Puts the stage on the screen, as the browser tells it, and takes it
     * off again - the handler sees both changes, as it would in a browser.
     */
    function screenTakenOffStage(arena: StubStage): void {
      stubFullscreen(arena);
      component['onFullscreenChange']();
      stubFullscreen(null);
      component['onFullscreenChange']();
    }

    it('follows the browser when it takes the arena off the main menu', () => {
      const arena = create();

      screenTakenOffStage(arena);

      expect(component['stageFullscreen'].fullscreen()).toBe(false);
    });

    /**
     * In the browser's fullscreen Escape never reaches the page: the
     * browser takes it to leave. For a film that Escape was its skip.
     */
    describe('while a film shows', () => {
      /** Shows a film on the bare stage and collects how it ends. */
      function showFilm(): FilmEnding[] {
        const films = component['films'];
        films.attach();
        const endings: FilmEnding[] = [];
        void films.play('tutorial').then((ending) => endings.push(ending));
        return endings;
      }

      it('skips the film, as the Escape the browser took would have', async () => {
        const arena = create();
        const endings = showFilm();

        screenTakenOffStage(arena);
        await settle();

        expect(endings).toEqual(['skipped']);
        expect(component['films'].showing()).toBeNull();
      });

      it('does nothing else: the stage stays over the viewport for the match the film came before', async () => {
        const arena = create();
        // On the main menu an Escape without a film leaves for the page.
        expect(component['flow'].panel()).toBe('menu');
        showFilm();

        screenTakenOffStage(arena);

        expect(component['stageFullscreen'].fullscreen()).toBe(true);
      });

      it('takes the logo page after the intro away instead, and does nothing else', () => {
        const arena = create();
        // The browser shows only an element of the page on the screen.
        document.body.append(arena);
        const splash = document.createElement('div');
        splash.id = SPLASH_ID;
        document.body.append(splash);
        void showLogoPage(document);

        screenTakenOffStage(arena);

        expect(splash.classList).toContain('done');
        expect(component['stageFullscreen'].fullscreen()).toBe(true);
        splash.remove();
        arena.remove();
      });

      it('asks for the browser’s screen again with the next gesture', async () => {
        const arena = create();
        showFilm();
        screenTakenOffStage(arena);
        arena.requestFullscreen.mockClear();

        component['flow'].togglePause();

        expect(arena.requestFullscreen).toHaveBeenCalledTimes(1);
      });
    });

    it('pauses a running match instead when the browser leaves fullscreen', () => {
      const arena = create();
      startMatch('vs-computer');

      screenTakenOffStage(arena);

      expect(component['hud'].paused()).toBe(true);
      expect(component['stageFullscreen'].fullscreen()).toBe(true);
    });

    it('pauses a match counting down when the browser leaves fullscreen', () => {
      const arena = create();
      startMatch('vs-computer');
      store.update({ currentState: GameState.COUNTDOWN, countdown: 2 });

      screenTakenOffStage(arena);

      expect(component['hud'].paused()).toBe(true);
    });

    /** A player inside the stage, which takes the screen for itself. */
    function playerInside(arena: StubStage): Element {
      const player = document.createElement('div');
      arena.contains = (node) => node === player;
      return player;
    }

    it('does not pause a match when the screen a player inside the stage held goes away', () => {
      const arena = create();
      const player = playerInside(arena);
      startMatch('vs-computer');
      stubFullscreen(player);
      component['onFullscreenChange']();

      stubFullscreen(null);
      component['onFullscreenChange']();

      expect(component['hud'].paused()).toBe(false);
      expect(component['stageFullscreen'].fullscreen()).toBe(true);
    });

    it('keeps a screen open when the browser fullscreen toggle goes off', () => {
      create();
      component['flow'].show('settings');

      component['stageFullscreen'].setNative(false);
      component['onFullscreenChange']();

      expect(component['stageFullscreen'].fullscreen()).toBe(true);
      expect(component['flow'].panel()).toBe('settings');
    });

    it('leaves on Escape where no browser fullscreen is there to leave', () => {
      create();

      component.onKeyDown(keyEvent('Escape', document.body));

      expect(component['stageFullscreen'].fullscreen()).toBe(false);
      expect(store.snapshot().keysPressed).not.toContain('Escape');
    });
  });

  describe('the menu', () => {
    it('opens on the main menu', () => {
      create();

      expect(component['flow'].panel()).toBe('menu');
    });

    it('shows a screen and comes back', () => {
      create();

      component['flow'].show('settings');
      expect(component['flow'].panel()).toBe('settings');

      component.onKeyDown(keyEvent('Escape', document.body));
      expect(component['flow'].panel()).toBe('menu');
    });

    it('goes back from the achievements to the profile', () => {
      create();

      component['flow'].show('achievements');
      component.onKeyDown(keyEvent('Escape', document.body));
      expect(component['flow'].panel()).toBe('profile');
    });

    it('takes no key while the work of a tap waits to run', () => {
      create();
      component['flow'].show('new-game');

      TestBed.inject(StageBusy).run(() => undefined);
      component.onKeyDown(keyEvent('Escape', document.body));

      expect(component['flow'].panel()).toBe('new-game');
    });

    it('leaves fullscreen on Escape from the main menu only', () => {
      create();

      component.onKeyDown(keyEvent('Escape', document.body));

      expect(component['stageFullscreen'].fullscreen()).toBe(false);
    });

    it('gets out of the way while a match is on', () => {
      create();
      startMatch('vs-computer');

      expect(component['flow'].panel()).toBeNull();
    });

    it('pauses the match on Escape and opens the pause menu', () => {
      create();
      startMatch('vs-computer');

      component.onKeyDown(keyEvent('Escape', document.body));

      expect(component['hud'].paused()).toBe(true);
      expect(component['flow'].panel()).toBe('pause');
    });

    it('opens the settings over a paused match', () => {
      create();
      startMatch('vs-computer');
      component['flow'].togglePause();

      component['flow'].show('settings');
      expect(component['flow'].panel()).toBe('settings');
      expect(component['flow'].backLabel()).toBe('Pause menu');

      component.onKeyDown(keyEvent('Escape', document.body));
      expect(component['flow'].panel()).toBe('pause');
    });

    it('resumes a paused match on Escape from the pause menu', () => {
      create();
      startMatch('vs-computer');
      component['flow'].togglePause();

      component.onKeyDown(keyEvent('Escape', document.body));

      expect(component['hud'].paused()).toBe(false);
      expect(component['flow'].panel()).toBeNull();
    });

    it('shows the result once the match is over', () => {
      create();
      startMatch('vs-computer');

      store.update({ endedBy: 'annihilation' });

      expect(component['flow'].panel()).toBe('over');
    });

    it('switches to the next level only once the old arena is vaporized', () => {
      storeWin(LEVELS[0].id);
      create();
      startMatch('vs-computer');
      const vaporized = new Subject<void>();
      (component as unknown as { thanos: unknown }).thanos = {
        vaporize$: () => vaporized,
      };
      const before = store.snapshot().levelId;
      store.update({ endedBy: 'annihilation' });

      component['matchEnd'].onMatchEnd('next');
      expect(store.snapshot().levelId).toBe(before);

      vaporized.complete();
      expect(store.snapshot().levelId).not.toBe(before);
    });

    it('puts the arena back on the canvas right before it is vaporized', () => {
      create();
      startMatch('vs-computer');
      const calls: string[] = [];
      (component['arenaStage'] as unknown as { painter: unknown }).painter = {
        showLastFrame: () => calls.push('show'),
        paint: () => undefined,
        dispose: () => undefined,
      };
      (component as unknown as { thanos: unknown }).thanos = {
        vaporize$: () => {
          calls.push('snapshot');
          return new Subject<void>();
        },
      };

      component['flow'].resetGame();

      expect(calls).toEqual(['show', 'snapshot']);
    });

    it('goes on without the effect when it never ends, and cancels it', () => {
      jest.useFakeTimers();
      try {
        create(false, true, false);
        startMatch('vs-computer');
        const settings = TestBed.inject(GameSettingsService);
        let cancelled = false;
        (component as unknown as { thanos: unknown }).thanos = {
          vaporize$: () =>
            new Observable<void>(() => () => {
              cancelled = true;
            }),
        };

        component['flow'].resetGame();
        expect(component['flow'].resetting()).toBe(true);

        jest.advanceTimersByTime(settings.value('vaporizeMs') + 5_000 - 1);
        expect(cancelled).toBe(false);
        jest.advanceTimersByTime(2);

        expect(cancelled).toBe(true);
        expect(component['flow'].resetting()).toBe(false);
        expect(store.snapshot().currentState).toBe(GameState.START);
      } finally {
        jest.useRealTimers();
      }
    });

    it('frees the stage even when clearing the arena fails', () => {
      create();
      startMatch('vs-computer');
      jest
        .spyOn(TestBed.inject(GameStateService), 'reset')
        .mockImplementation(() => {
          throw new Error('no GPU');
        });
      const vaporized = new Subject<void>();
      (component as unknown as { thanos: unknown }).thanos = {
        vaporize$: () => vaporized,
      };
      const error = jest.fn();

      component['flow'].resetGame$().subscribe({ error });
      vaporized.complete();

      expect(component['flow'].resetting()).toBe(false);
      expect(error).toHaveBeenCalledWith(expect.any(Error));
    });

    it('frees the stage when the effect fails before it even starts', () => {
      create();
      startMatch('vs-computer');
      const consoleError = jest
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      try {
        (component as unknown as { thanos: unknown }).thanos = {
          vaporize$: () => {
            throw new Error('no context');
          },
        };

        component['flow'].resetGame();

        expect(component['flow'].resetting()).toBe(false);
        expect(store.snapshot().currentState).toBe(GameState.START);
        expect(consoleError).toHaveBeenCalledWith(
          'The arena could not be vaporized',
          expect.any(Error)
        );
      } finally {
        consoleError.mockRestore();
      }
    });

    describe('the achievements screen', () => {
      stubRendering();

      it('opens the achievements from the profile and leads back to it', async () => {
        create(false, true, true, [recordingPainters()]);
        component['flow'].show('profile');
        await fixture.whenStable();
        const host: HTMLElement = fixture.nativeElement;

        host.querySelector<HTMLButtonElement>('button.trophies')?.click();
        await fixture.whenStable();
        expect(component['flow'].panel()).toBe('achievements');

        host
          .querySelector<HTMLButtonElement>(
            'feat-lazy-bac-game-achievements button.back'
          )
          ?.click();
        expect(component['flow'].panel()).toBe('profile');
      });
    });

    /**
     * The stage after the effect waits for its own render, so these tests
     * render the template.
     */
    describe('the hidden arena', () => {
      stubRendering();

      /**
       * Runs a match through the vaporize effect to its end, with the arena
       * frame wired up by hand, and gives back that frame along with the two
       * events it waits for: the stage rendering what follows (a change
       * detection, which runs the after-render hooks) and the arena painting
       * its next frame.
       */
      function vaporizedArena(): {
        div: HTMLDivElement;
        render: () => void;
        paint: () => void;
      } {
        create(false, true, true, [recordingPainters()]);
        startMatch('vs-computer');
        const div = document.createElement('div');
        (component as unknown as { arenaFrame: () => unknown }).arenaFrame =
          () => ({ nativeElement: div });
        const vaporized = new Subject<void>();
        (component as unknown as { thanos: unknown }).thanos = {
          vaporize$: () => vaporized,
        };

        component['flow'].resetGame();
        expect(div.style.visibility).toBe('');
        vaporized.complete();
        expect(div.style.visibility).toBe('hidden');

        const frame = {
          view: { x: 0, y: 0, width: 320, height: 140 },
          dynamicWalls: [],
          deltaTimeSec: 0,
        } as unknown as ArenaFrame;
        return {
          div,
          render: () => fixture.detectChanges(),
          paint: () => component['stageFrame'].scene.painted?.(frame),
        };
      }

      it('stays out of sight after the effect until the stage rendered and the next frame is painted', () => {
        const { div, render, paint } = vaporizedArena();

        paint();
        expect(div.style.visibility).toBe('hidden');

        render();

        expect(div.style.visibility).toBe('');
      });

      it('stays out of sight until the frame painted after the stage rendered', () => {
        const { div, render, paint } = vaporizedArena();

        render();
        expect(div.style.visibility).toBe('hidden');

        paint();

        expect(div.style.visibility).toBe('');
      });
    });

    it('speaks German once the player picks it', () => {
      create();
      TestBed.inject(GameStateService).setDifficulty('hard');
      expect(component['hud'].clockLabel()).toBe('Game time');

      TestBed.inject(I18nService).setLanguage('de');

      expect(component['hud'].clockLabel()).toBe('Spielzeit');
      expect(component['hud'].difficultyName()).toBe('Schwer');
      expect(component['flow'].backLabel()).toBe('Menü');
    });

    it('names the profile as the way back from the achievements, in German', () => {
      create();
      TestBed.inject(I18nService).setLanguage('de');

      component['flow'].show('achievements');

      expect(component['flow'].backLabel()).toBe('Profil');
    });
  });

  describe('a new game', () => {
    it('opens on the mode last played, and its levels after a match', () => {
      create();
      component['flow'].setPlayKind('free');

      component['flow'].openNewGame();
      expect(component['flow'].panel()).toBe('new-game');
      expect(component['flow'].newGameEntry()).toEqual({
        kind: 'free',
        step: 'mode',
      });

      component['matchEnd'].onMatchEnd('levels');
      expect(component['flow'].newGameEntry()).toEqual({
        kind: 'free',
        step: 'level',
      });
    });

    it('opens the daily level, which has no level to choose, on its mode', () => {
      create();
      component['flow'].setPlayKind('daily');

      component['matchEnd'].onMatchEnd('levels');

      expect(component['flow'].newGameEntry()).toEqual({
        kind: 'daily',
        step: 'mode',
      });
    });
  });

  describe('the campaign ladder', () => {
    it('marks the levels the ladder has not opened', () => {
      create();
      TestBed.inject(GameStateService).setMode('vs-computer');

      expect(TestBed.inject(CampaignService).locks()[LEVELS[2].id]).toBe(
        `Win ${levelTitle(LEVELS[1])} to unlock`
      );
      expect(LEVELS[0].id in TestBed.inject(CampaignService).locks()).toBe(
        false
      );
    });

    it('locks the next level on the result screen until it is open', () => {
      create();
      startMatch('vs-computer');
      const before = store.snapshot().levelId;
      store.update({ endedBy: 'annihilation' });

      expect(component['hud'].upcomingLock()).toBe(
        `Win ${levelTitle(LEVELS[0])} to unlock`
      );
      component['matchEnd'].onMatchEnd('next');
      expect(store.snapshot().levelId).toBe(before);
    });
  });

  describe('the arena', () => {
    it('draws a level in an arena the player picked and earned, in its own otherwise', () => {
      create();
      TestBed.inject(GameSettingsService).set('freePlay', true);
      const own = component['arenaStage'].theme();

      TestBed.inject(ArenaChoice).pick(LEVELS[2].id);
      expect(component['arenaStage'].theme()).toEqual(own);

      localStorage.setItem(
        PROGRESS_STORAGE_KEY,
        JSON.stringify({ medals: { [LEVELS[2].id]: { easy: 'gold' } } })
      );
      create();
      TestBed.inject(GameSettingsService).set('freePlay', true);
      TestBed.inject(ArenaChoice).pick(LEVELS[2].id);
      expect(component['arenaStage'].theme()).toEqual(arenaTheme(LEVELS[2].id));

      // The campaign draws every level in its own.
      TestBed.inject(GameSettingsService).set('freePlay', false);
      expect(component['arenaStage'].theme()).toEqual(own);
    });

    describe('on the briefing', () => {
      stubRendering();

      it('takes the pick of the new game briefing, and shows it there', async () => {
        create(false, true, true, [recordingPainters()]);
        component['flow'].show('new-game');
        await fixture.whenStable();
        const newGame = fixture.debugElement.query(
          (element) => element.name === 'feat-lazy-bac-game-new-game'
        ).componentInstance as NewGameComponent;

        newGame.arenaChange.emit(LEVELS[2].id);
        await fixture.whenStable();

        expect(TestBed.inject(ArenaChoice).picked()).toBe(LEVELS[2].id);
        expect(newGame.arena()).toBe(LEVELS[2].id);
        expect(newGame.arenaLocks()).toEqual(
          TestBed.inject(ProgressService).arenaLocks()
        );
      });
    });
  });
});
