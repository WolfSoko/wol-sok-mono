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
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/translate.pipe';
import { GameSettingsService } from '../settings.service';
import { type FilmProgress, FilmScreen, type FilmShowing } from './film-screen';
import { filmVolume } from './film-volume';

/** The error a browser refuses playback with while no gesture allows it. */
const PLAYBACK_REFUSED = 'NotAllowedError';

/**
 * How long a pause nobody here asked for may stay unexplained, in ms: a
 * page on its way to the background has its picture paused first and is
 * told that it is hidden a moment later.
 */
export const FILM_PAUSE_GRACE_MS = 300;

/**
 * The film on the stage's screen ({@link FilmScreen}): a `<video>` over
 * the whole stage, above everything else on it, with the way to skip it.
 *
 * - It plays with sound wherever the browser lets it. Before the page's
 *   first gesture a browser tab refuses that (an installed app does not):
 *   the film then plays without its sound rather than not at all.
 * - A tap or click anywhere skips it; so do Escape, Enter and Space, which
 *   the stage hands to `FilmScreen.keyDown`. The Skip button takes the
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
  },
})
export class FilmPlayerComponent {
  protected readonly films = inject(FilmScreen);
  private readonly settings = inject(GameSettingsService);
  private readonly document = inject(DOCUMENT);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  /** True once the browser refused the sound of the film on the screen. */
  private readonly soundRefused = signal(false);
  /** The film on the screen and the picture it plays in. */
  private playing: { film: FilmShowing; video: HTMLVideoElement } | null = null;
  /** True while the film is held because the page is hidden. */
  private held = false;
  private pauseCheck: ReturnType<typeof setTimeout> | null = null;

  /** How loud the films play, from the device's sound settings. */
  private readonly volume = computed(() =>
    filmVolume({
      sound: this.settings.value('sound'),
      music: this.settings.value('music'),
      musicVolume: this.settings.value('musicVolume'),
      effects: this.settings.value('effects'),
      effectsVolume: this.settings.value('effectsVolume'),
    })
  );

  public constructor() {
    const detach = this.films.attach(() => this.progress());
    inject(DestroyRef).onDestroy(() => {
      detach();
      this.forgetPause();
    });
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
      this.held = true;
      playing.video.pause();
    } else if (this.held) {
      this.held = false;
      void this.play(playing.film, playing.video);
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

  /** True while `film` stands still on a visible page without having ended. */
  private pausedByOthers(film: FilmShowing, video: HTMLVideoElement): boolean {
    return (
      this.playing?.film === film &&
      video.paused &&
      !video.ended &&
      !this.held &&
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
      this.held = false;
      this.forgetPause();
      // Its sound must not play on while the picture fades.
      left?.video.pause();
      return;
    }
    this.playing = { film, video };
    this.soundRefused.set(false);
    setSound(video, this.volume());
    // A film that comes up on a hidden page waits for it to be looked at.
    this.held = this.document.hidden;
    if (!this.held) {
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

function isRefusal(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === PLAYBACK_REFUSED
  );
}
