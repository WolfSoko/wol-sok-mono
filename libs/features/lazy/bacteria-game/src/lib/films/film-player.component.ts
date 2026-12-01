import { A11yModule } from '@angular/cdk/a11y';
import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/translate.pipe';
import { GameSettingsService } from '../settings.service';
import { soundSettingsOf } from '../sound/game-sound-settings';
import {
  type FilmEnding,
  type FilmProgress,
  FilmScreen,
  type FilmShowing,
} from './film-screen';
import { filmVolume } from './film-volume';

/** The error a browser refuses playback with while no gesture allows it. */
const PLAYBACK_REFUSED = 'NotAllowedError';

/**
 * How long a pause nobody here asked for may stay unexplained, in ms: a
 * page on its way to the background has its picture paused first and is
 * told that it is hidden a moment later.
 */
export const FILM_PAUSE_GRACE_MS = 300;

/** How long a film fades as it leaves the screen, in ms. */
export const FILM_LEAVE_MS = 250;

const MS_PER_SECOND = 1_000;

/**
 * The endings after which a film stops loading its file: it did not play
 * as it should, or the game took it off the screen, and what is left of
 * the file would be fetched for nobody. A film the player watched or
 * skipped loads on: the browser's cache then has it whole the next time.
 */
const UNFINISHED: ReadonlySet<FilmEnding> = new Set(['failed', 'closed']);

/**
 * The film on the stage's screen ({@link FilmScreen}): a `<video>` over
 * the whole stage, above everything else on it, with the way to skip it.
 *
 * - A film that names a moment for its title
 *   ({@link FilmShowing.titleFromMs}, the intro) shows the game's name on
 *   the right of its picture from then on.
 * - It plays with sound wherever the browser lets it. Before the page's
 *   first gesture a browser tab refuses that (an installed app does not):
 *   the film then plays without its sound rather than not at all.
 * - A tap or click anywhere skips it; so do Escape, Enter and Space, which
 *   `StageInput` hands to `FilmScreen.keyDown`. The Skip button takes the
 *   focus while the film shows and the control that had it gets it back
 *   (the CDK's focus trap). For a moment after a film is gone
 *   (`FilmScreen.settling`) a shield keeps taps from what lay under it.
 * - A film that cannot be played - no file, no decoder, playback refused
 *   even muted - is reported as failed at once. The deadlines for one that
 *   never starts or never ends are `FilmScreen`'s, which asks here how far
 *   the picture is before it gives a film up.
 * - A hidden page holds the film, as it holds the game's music: the
 *   picture is paused - by the browser, as phones do, or here - and plays
 *   on once the page is back on the screen, since the player never asked
 *   it to stop and there is no control to start it again. A pause while
 *   the page stays visible is the system's or the player's own (a call,
 *   headphones pulled, a media key): resuming would fight it, so the film
 *   gives the screen back instead (`closed`).
 * - A film that failed or was closed stops loading its file once it has
 *   faded from the screen; one the player watched or skipped loads on, so
 *   the browser's cache has it whole the next time.
 */
@Component({
  selector: 'feat-lazy-bac-game-film-player',
  imports: [A11yModule, MatButtonModule, MatIconModule, TranslatePipe],
  templateUrl: './film-player.component.html',
  styleUrl: './film-player.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(click)': 'skip()',
    '(document:visibilitychange)': 'followVisibility()',
    '[style.--film-leave]': 'leave',
  },
})
export class FilmPlayerComponent {
  protected readonly films = inject(FilmScreen);
  private readonly sound = soundSettingsOf(inject(GameSettingsService));
  private readonly document = inject(DOCUMENT);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  /** True once the browser refused the sound of the film on the screen. */
  private readonly soundRefused = signal(false);
  /**
   * True once the film on the screen has played to the moment its title
   * shows ({@link FilmShowing.titleFromMs}).
   */
  protected readonly titleShown = signal(false);
  /**
   * The film on the screen, the picture it plays in, and whether that
   * picture has run yet (its `playing` event).
   */
  private playing: {
    film: FilmShowing;
    video: HTMLVideoElement;
    ran: boolean;
  } | null = null;
  private pauseCheck: ReturnType<typeof setTimeout> | null = null;

  /** The fade of a film that leaves, as the stylesheet takes it. */
  protected readonly leave = `${FILM_LEAVE_MS}ms`;

  /** How loud the films play, from the device's sound settings. */
  private readonly volume = computed(() => filmVolume(this.sound));

  public constructor() {
    const detach = this.films.attach({
      progress: () => this.progress(),
      lengthMs: () => this.lengthMs(),
    });
    inject(DestroyRef).onDestroy(() => {
      // The stage goes, and the picture with it: nothing is left to fade.
      const left = this.playing?.video;
      this.playing = null;
      detach();
      this.forgetPause();
      if (left !== undefined) {
        stopLoading(left);
      }
    });
    this.films.endings
      .pipe(takeUntilDestroyed())
      .subscribe(({ ending }) => this.letGo(ending));
    // A film starts once its picture is in the page, and stops as it leaves.
    effect(() => {
      const film = this.films.showing();
      const video = this.video()?.nativeElement ?? null;
      untracked(() => this.follow(film, video));
    });
    // The sound follows the settings while the film plays.
    effect(() => {
      const video = this.video()?.nativeElement;
      if (video !== undefined) {
        setSound(video, this.soundRefused() ? 0 : this.volume());
      }
    });
  }

  /** How far the film is, read off its picture rather than its events. */
  private progress(): FilmProgress {
    const video = this.playing?.video ?? null;
    if (video === null) {
      return 'loading';
    }
    if (video.ended) {
      return 'over';
    }
    return video.currentTime > 0 && !video.paused ? 'running' : 'loading';
  }

  /** How long the film runs, once its picture has told. */
  private lengthMs(): number | null {
    const seconds = this.playing?.video.duration;
    return seconds !== undefined && Number.isFinite(seconds)
      ? seconds * MS_PER_SECOND
      : null;
  }

  /**
   * The film on the screen has ended: one that failed or was closed stops
   * loading. Not before it has faded - the picture would jump back to its
   * poster under the fade - and not where the next film plays in the same
   * picture by then.
   */
  private letGo(ending: FilmEnding): void {
    const video = this.playing?.video;
    if (video === undefined || !UNFINISHED.has(ending)) {
      return;
    }
    setTimeout(() => {
      if (this.playing?.video !== video) {
        stopLoading(video);
      }
    }, FILM_LEAVE_MS);
  }

  protected skip(): void {
    const film = this.films.showing();
    if (film !== null) {
      this.films.skip(film);
    }
  }

  /**
   * The page went to the background or came back: the film is held while
   * nobody can see it, and plays on from where it stood.
   */
  protected followVisibility(): void {
    const playing = this.playing;
    if (playing === null) {
      return;
    }
    if (this.document.hidden) {
      playing.video.pause();
    } else {
      void this.play(playing.film, playing.video);
    }
  }

  /** The picture runs: the film's length counts from now. */
  protected started(film: FilmShowing): void {
    if (this.playing?.film === film) {
      this.playing.ran = true;
    }
    this.films.reportStarted(film);
  }

  /**
   * The picture's clock moved: the film's title shows once it reaches the
   * title's moment. Read off the picture, not a timer, so a film that
   * started late or stalled shows it on the same frame.
   */
  protected timeUpdate(film: FilmShowing, video: HTMLVideoElement): void {
    if (
      film.titleFromMs !== null &&
      video.currentTime * MS_PER_SECOND >= film.titleFromMs
    ) {
      this.titleShown.set(true);
    }
  }

  /**
   * The picture was paused. Nothing to do at the film's end, as it leaves
   * the screen or while the page is hidden; any other pause is not the
   * film's own, and ends it unless the page turns out to be hidden.
   */
  protected paused(film: FilmShowing, video: HTMLVideoElement): void {
    if (!this.pausedByOthers(film, video)) {
      return;
    }
    this.forgetPause();
    this.pauseCheck = setTimeout(() => {
      this.pauseCheck = null;
      if (this.pausedByOthers(film, video)) {
        this.films.finish(film, 'closed');
      }
    }, FILM_PAUSE_GRACE_MS);
  }

  /**
   * True while `film` stands still on a visible page without having ended,
   * after its picture ran. A pause before that is part of a start that
   * failed - WebKit pauses a picture it cannot play, before or without its
   * error - and the start's deadline judges it (`failed`), not this.
   */
  private pausedByOthers(film: FilmShowing, video: HTMLVideoElement): boolean {
    return (
      this.playing?.film === film &&
      this.playing.ran &&
      video.paused &&
      !video.ended &&
      !this.document.hidden
    );
  }

  private forgetPause(): void {
    if (this.pauseCheck !== null) {
      clearTimeout(this.pauseCheck);
      this.pauseCheck = null;
    }
  }

  private follow(
    film: FilmShowing | null,
    video: HTMLVideoElement | null
  ): void {
    if (film === null || video === null) {
      const left = this.playing;
      this.playing = null;
      // The next film comes up without its title, even for the moment
      // before this hears of it.
      this.titleShown.set(false);
      this.forgetPause();
      // Its sound must not play on while the picture fades.
      left?.video.pause();
      return;
    }
    if (this.playing?.film !== film) {
      // A film that took another's place without a moment between them.
      this.titleShown.set(false);
    }
    if (this.playing?.film !== film || this.playing.video !== video) {
      this.playing = { film, video, ran: false };
    }
    this.soundRefused.set(false);
    setSound(video, this.volume());
    // A film that comes up on a hidden page waits for it to be looked at.
    if (!this.document.hidden) {
      void this.play(film, video);
    }
  }

  /** Plays the film with its sound, and without where the browser refuses it. */
  private async play(
    film: FilmShowing,
    video: HTMLVideoElement
  ): Promise<void> {
    try {
      await video.play();
    } catch (error) {
      if (!isRefusal(error)) {
        this.films.finish(film, 'failed');
        return;
      }
      this.soundRefused.set(true);
      setSound(video, 0);
      await video.play().catch(() => this.films.finish(film, 'failed'));
    }
  }
}

/** Sets a picture's sound to a volume from 0 to 1 - muted at 0. */
function setSound(video: HTMLVideoElement, volume: number): void {
  video.muted = volume === 0;
  video.volume = volume;
}

/**
 * Lets a picture go of its file: the browser gives up what it still loads
 * of it. The picture's poster stays.
 */
function stopLoading(video: HTMLVideoElement): void {
  video.removeAttribute('src');
  video.load();
}

function isRefusal(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === PLAYBACK_REFUSED
  );
}
