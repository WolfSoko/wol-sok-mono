import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import type { TranslationKey } from '../i18n/game-texts';
import { onGameSite } from '../support/game-support';
import {
  filmAbout,
  FilmId,
  FILMS,
  filmSources,
  filmTitle,
} from './film-catalog';

/**
 * How a film ended for whoever asked for it: played to its end, skipped by
 * the player, or never shown as it should - no player on the stage,
 * another film on the screen, the file missing or undecodable, a line too
 * slow. The game goes on alike after all three.
 */
export type FilmEnding = 'watched' | 'skipped' | 'failed';

/**
 * How far the film on the screen is, as its player sees it right now:
 * still `loading`, `running`, or `over` once it played to its end.
 */
export type FilmProgress = 'loading' | 'running' | 'over';

/** The film on the screen, as its player shows it. */
export interface FilmShowing {
  readonly id: FilmId;
  readonly video: string;
  /** The film's first frame, shown until its picture runs. */
  readonly poster: string;
  readonly title: TranslationKey;
  /** The film in one line, shown over it where `captioned`. */
  readonly about: TranslationKey;
  readonly captioned: boolean;
}

/** A film that has left the screen, and how. */
export interface FilmEnded {
  readonly id: FilmId;
  readonly ending: FilmEnding;
}

export interface FilmPlayOptions {
  /** How long the film may take to start, {@link FILM_START_TIMEOUT_MS} unless told. */
  readonly startWithinMs?: number;
}

/** A film that does not run by then has failed: the line is too slow. */
export const FILM_START_TIMEOUT_MS = 6_000;
/**
 * A film still on the screen this long past its length has failed: it
 * stalled, or the browser paused it.
 */
export const FILM_OVERRUN_MS = 3_000;
/**
 * A deadline is counted in steps this long, in ms. A film needs the page's
 * thread to start, and the game blocks it for seconds as it starts up: one
 * long timer would be up the moment the thread is free again, before the
 * film had any chance. Counted in steps, a block costs the film one step.
 */
export const FILM_DEADLINE_STEP_MS = 250;
/**
 * A tap or key this soon after a film came up does not skip it: it was on
 * its way before there was a film to skip.
 */
export const FILM_SKIP_GUARD_MS = 400;

/** The keys that skip a film, as its tap does. */
const SKIP_KEYS: ReadonlySet<string> = new Set(['Escape', 'Enter', ' ']);

/**
 * The stage's screen for the rendered films: it shows one film at a time
 * and tells whoever asked how it ended. Provided by the stage component,
 * one per stage; `FilmPlayerComponent` plays what {@link showing} holds.
 *
 * Every film fails open, and the deadlines that see to it are kept here,
 * not in the player: a film that does not start in time, runs past its
 * length or has no player to show it ends as `failed`, so no caller waits
 * for a film for good and {@link showing} - which silences the game's
 * music - never sticks. A deadline asks the player how far the film is
 * before it gives the film up: the picture plays off the page's thread,
 * and on a busy page - the game starting up - its events arrive after the
 * timer does.
 */
@Injectable()
export class FilmScreen {
  private readonly onSite = onGameSite();
  private readonly current = signal<FilmShowing | null>(null);
  private readonly ended = new Subject<FilmEnded>();
  /** How far the stage's player is with the film - null without a player. */
  private progress: (() => FilmProgress) | null = null;
  /** False for a moment after a film came up, see {@link FILM_SKIP_GUARD_MS}. */
  private skippable = false;
  /** True once the film on the screen runs: its picture moves. */
  private running = false;
  private resolveEnding: (ending: FilmEnding) => void = () => undefined;
  private guard: ReturnType<typeof setTimeout> | null = null;
  /** Up for the film that does not start, and then for one that never ends. */
  private deadline: ReturnType<typeof setTimeout> | null = null;

  /** The film on the screen, null for none. */
  public readonly showing = this.current.asReadonly();
  /** Every film that left the screen after it was shown, and how. */
  public readonly endings: Observable<FilmEnded> = this.ended.asObservable();

  public constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.end('failed');
      this.ended.complete();
    });
  }

  /**
   * The stage's player takes the films from here on, until the function
   * returned is called. Without a player a film fails at once. `progress`
   * tells how far the player is with the film on the screen; a player
   * that tells nothing counts as loading until its events say otherwise.
   */
  public attach(progress: () => FilmProgress = () => 'loading'): () => void {
    this.progress = progress;
    return () => {
      this.progress = null;
      this.end('failed');
    };
  }

  /**
   * True while a film asked for would be shown: a player is on the stage
   * and no other film on the screen.
   */
  public canShow(): boolean {
    return this.progress !== null && this.current() === null;
  }

  /**
   * Shows a film and resolves with how it ended - never rejecting, and at
   * once with `failed` where it cannot be shown ({@link canShow}).
   */
  public play(
    id: FilmId,
    { startWithinMs = FILM_START_TIMEOUT_MS }: FilmPlayOptions = {}
  ): Promise<FilmEnding> {
    if (!this.canShow()) {
      return Promise.resolve('failed');
    }
    const showing: FilmShowing = {
      id,
      ...filmSources(id, this.onSite),
      title: filmTitle(id),
      about: filmAbout(id),
      captioned: FILMS[id].captioned,
    };
    return new Promise((resolve) => {
      this.resolveEnding = resolve;
      this.skippable = false;
      this.guard = setTimeout(() => {
        this.skippable = true;
      }, FILM_SKIP_GUARD_MS);
      this.deadlineIn(startWithinMs, () => this.startIsDue(showing));
      this.running = false;
      this.current.set(showing);
    });
  }

  /** The player's word that the film runs: its length counts from now. */
  public reportStarted(showing: FilmShowing): void {
    if (this.current() !== showing || this.running) {
      return;
    }
    this.running = true;
    this.deadlineIn(FILMS[showing.id].lengthMs + FILM_OVERRUN_MS, () =>
      this.finish(showing, this.progress?.() === 'over' ? 'watched' : 'failed')
    );
  }

  /**
   * Takes the film off the screen. A film that is gone already is left
   * alone: its player's late word must not end the next one.
   */
  public finish(showing: FilmShowing, ending: FilmEnding): void {
    if (this.current() === showing) {
      this.end(ending);
    }
  }

  /** The player's tap: skips the film, but for a tap made before it came up. */
  public skip(showing: FilmShowing): void {
    if (this.skippable) {
      this.finish(showing, 'skipped');
    }
  }

  /** Takes whatever film shows off the screen, as skipped. */
  public close(): void {
    this.end('skipped');
  }

  /**
   * A key pressed on the stage: true while a film shows, which takes every
   * key from the game then - Escape, Enter and Space skip it.
   */
  public keyDown(event: KeyboardEvent): boolean {
    const showing = this.current();
    if (showing === null) {
      return false;
    }
    if (SKIP_KEYS.has(event.key) && !hasModifier(event)) {
      // The key must not also press the control in focus or scroll the page.
      event.preventDefault();
      if (!event.repeat) {
        this.skip(showing);
      }
    }
    return true;
  }

  /**
   * The film has had its time to start: it fails, unless its player has
   * it running - or over already - without having got word through.
   */
  private startIsDue(showing: FilmShowing): void {
    switch (this.progress?.()) {
      case 'running':
        this.reportStarted(showing);
        break;
      case 'over':
        this.finish(showing, 'watched');
        break;
      default:
        this.finish(showing, 'failed');
    }
  }

  /**
   * Sets the one deadline of the film on the screen, `ms` from now -
   * counted in steps of {@link FILM_DEADLINE_STEP_MS}, so the time the
   * page's thread was blocked hardly passes for it.
   */
  private deadlineIn(ms: number, due: () => void): void {
    this.clearDeadline();
    const step = Math.min(ms, FILM_DEADLINE_STEP_MS);
    this.deadline = setTimeout(() => {
      if (ms > step) {
        this.deadlineIn(ms - step, due);
      } else {
        due();
      }
    }, step);
  }

  private clearDeadline(): void {
    if (this.deadline !== null) {
      clearTimeout(this.deadline);
      this.deadline = null;
    }
  }

  private end(ending: FilmEnding): void {
    const showing = this.current();
    if (showing === null) {
      return;
    }
    this.clearDeadline();
    if (this.guard !== null) {
      clearTimeout(this.guard);
      this.guard = null;
    }
    this.current.set(null);
    this.resolveEnding(ending);
    this.ended.next({ id: showing.id, ending });
  }
}

function hasModifier(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.metaKey || event.altKey;
}
