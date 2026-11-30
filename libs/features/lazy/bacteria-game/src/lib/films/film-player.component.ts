import { A11yModule } from '@angular/cdk/a11y';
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
 * The film on the stage's screen ({@link FilmScreen}): a `<video>` over
 * the whole stage, above everything else on it, with the way to skip it.
 *
 * - It plays with sound wherever the browser lets it. Before the page's
 *   first gesture a browser tab refuses that (an installed app does not):
 *   the film then plays without its sound rather than not at all.
 * - A tap or click anywhere skips it; so do Escape, Enter and Space, which
 *   the stage hands to `FilmScreen.keyDown`. The Skip button takes the
 *   focus while the film shows and the control that had it gets it back
 *   (the CDK's focus trap).
 * - A film that cannot be played - no file, no decoder, playback refused
 *   even muted - is reported as failed at once. The deadlines for one that
 *   never starts or never ends are `FilmScreen`'s, which asks here how far
 *   the picture is before it gives a film up.
 */
@Component({
  selector: 'feat-lazy-bac-game-film-player',
  imports: [A11yModule, MatButtonModule, MatIconModule, TranslatePipe],
  templateUrl: './film-player.component.html',
  styleUrl: './film-player.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(click)': 'skip()' },
})
export class FilmPlayerComponent {
  protected readonly films = inject(FilmScreen);
  private readonly settings = inject(GameSettingsService);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  /** True once the browser refused the sound of the film on the screen. */
  private readonly soundRefused = signal(false);
  /** The picture the film on the screen plays in, to stop it as it leaves. */
  private playing: HTMLVideoElement | null = null;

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
    inject(DestroyRef).onDestroy(this.films.attach(() => this.progress()));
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
    const video = this.playing;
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

  private follow(
    film: FilmShowing | null,
    video: HTMLVideoElement | null
  ): void {
    if (film === null || video === null) {
      // Its sound must not play on while the picture fades.
      this.playing?.pause();
      this.playing = null;
      return;
    }
    this.playing = video;
    void this.start(film, video);
  }

  /** Plays the film with its sound, and without where the browser refuses it. */
  private async start(
    film: FilmShowing,
    video: HTMLVideoElement
  ): Promise<void> {
    this.soundRefused.set(false);
    setSound(video, this.volume());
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
