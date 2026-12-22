import {
  FILM_SKIP_GUARD_MS,
  hasModifier,
  isSkipKey,
  isSkipKeyName,
} from './films/skip-keys';
import { SPLASH_ID } from '@wolsok/feat-shared-bacteria-engine/site';
import { fullscreenElementOf } from './fullscreen';

/**
 * The id of the loading screen an app may put into its index.html: the
 * game site's, kept with its paths so the admin area takes it down too
 * without the game (#3218).
 */
export { SPLASH_ID };

/** The class on which the app's stylesheet fades the loading screen out. */
export const SPLASH_HIDDEN_CLASS = 'done';

/**
 * The class that makes the loading screen the logo page: its loading bar
 * and note hidden, since nothing loads any more. The app's fallback timer
 * leaves a loading screen the game has taken over alone.
 */
export const LOGO_PAGE_CLASS = 'logo-page';

/** How long the loading screen fades, in or out, in ms: the app's transition. */
export const SPLASH_FADE_MS = 400;

/** How long the logo page stays once it has faded in, in ms. */
export const LOGO_PAGE_HOLD_MS = 1_500;

/**
 * Fades out the loading screen the app showed while the game downloaded,
 * if it has one, and takes it away.
 */
export function dismissSplash(doc: Document): void {
  const splash = doc.getElementById(SPLASH_ID);
  if (splash == null) {
    return;
  }
  splash.classList.add(SPLASH_HIDDEN_CLASS);
  setTimeout(() => splash.remove(), SPLASH_FADE_MS);
}

/**
 * Fades out the loading screen but keeps it in the page, for the logo page
 * after the intro ({@link showLogoPage}).
 */
export function hideSplash(doc: Document): void {
  doc.getElementById(SPLASH_ID)?.classList.add(SPLASH_HIDDEN_CLASS);
}

/**
 * Puts the loading screen where it can be seen: into whatever element the
 * browser shows on the whole screen - the stage on a touch device - which
 * sits in the browser's top layer, where nothing outside it is seen, and
 * back into the page's body once none is. Its styles go by its id, so they
 * follow it. After a move it is laid out at once, or a fade that follows
 * would not run. Does nothing where it is already, or without one.
 */
export function placeSplash(doc: Document): void {
  const splash = doc.getElementById(SPLASH_ID);
  const host = fullscreenElementOf(doc) ?? doc.body;
  if (splash == null || splash.parentElement === host) {
    return;
  }
  host.append(splash);
  splash.getBoundingClientRect();
}

/**
 * Brings the loading screen back as the logo page (round logo and title,
 * no loading bar) and resolves once it starts to fade out into the menu:
 * after {@link LOGO_PAGE_HOLD_MS}, or at once on a tap or Escape, Enter or
 * Space ({@link LogoPage}). Resolves at once where the page has no loading
 * screen.
 */
export function showLogoPage(doc: Document): Promise<void> {
  const splash = doc.getElementById(SPLASH_ID);
  if (splash == null) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const page = new LogoPage(doc, splash, () => {
      if (activePage === page) {
        activePage = null;
      }
      resolve();
    });
    activePage = page;
    page.show();
  });
}

/**
 * Takes the logo page away at once, if one shows: the game took the screen
 * (a match that started by itself, the Escape the browser took to leave
 * its fullscreen). Tells whether one showed.
 */
export function endLogoPage(): boolean {
  const page = activePage;
  page?.leave();
  return page !== null;
}

/** The logo page on the screen - one per page at most. */
let activePage: LogoPage | null = null;

/**
 * The loading screen shown again as the logo page, until it leaves.
 *
 * - It shows over the stage the browser shows fullscreen too
 *   ({@link placeSplash}).
 * - A tap, or Escape, Enter or Space, takes it away at once, but not in
 *   its first {@link FILM_SKIP_GUARD_MS}: the second tap of the double tap
 *   that skipped the film was not meant for it.
 * - While it shows, no key pressed alone reaches the game - the menu
 *   behind it must not be pressed unseen - and neither does the release of
 *   the key that took it away, which would press the control in focus.
 * - Taken away by others meanwhile (the app's fallback, a page of its own,
 *   the game opening anew), it lets go of the keys at once.
 */
class LogoPage {
  private guarded = true;
  private readonly timers: ReturnType<typeof setTimeout>[] = [];
  private readonly onKeyDown = (event: KeyboardEvent): void =>
    this.keyDown(event);
  private readonly onKeyUp = (event: KeyboardEvent): void => this.keyUp(event);
  private readonly onTap = (event: Event): void => this.tap(event);

  public constructor(
    private readonly doc: Document,
    private readonly splash: HTMLElement,
    private readonly left: () => void
  ) {}

  public show(): void {
    placeSplash(this.doc);
    this.splash.classList.add(LOGO_PAGE_CLASS);
    this.splash.classList.remove(SPLASH_HIDDEN_CLASS);
    this.timers.push(
      setTimeout(() => (this.guarded = false), FILM_SKIP_GUARD_MS),
      setTimeout(() => this.leave(), SPLASH_FADE_MS + LOGO_PAGE_HOLD_MS)
    );
    // Capturing on the document, ahead of the game's own key listeners.
    this.doc.addEventListener('keydown', this.onKeyDown, true);
    this.doc.addEventListener('keyup', this.onKeyUp, true);
    this.splash.addEventListener('click', this.onTap);
  }

  private keyDown(event: KeyboardEvent): void {
    if (this.letsKeyThrough(event)) {
      return;
    }
    holdBack(event);
    if (isSkipKey(event) && !this.guarded && !event.repeat) {
      keepRelease(this.doc, event.key);
      this.leave();
    }
  }

  private keyUp(event: KeyboardEvent): void {
    if (!this.letsKeyThrough(event)) {
      holdBack(event);
    }
  }

  /** A shortcut, or any key once others took the page away. */
  private letsKeyThrough(event: KeyboardEvent): boolean {
    if (this.takenAway()) {
      this.leave();
      return true;
    }
    return hasModifier(event);
  }

  private tap(event: Event): void {
    // Over the stage the tap is the logo page's, not the stage's.
    event.stopPropagation();
    if (!this.guarded) {
      this.leave();
    }
  }

  /** True once something else took the loading screen away or hid it. */
  private takenAway(): boolean {
    return (
      !this.splash.isConnected ||
      this.splash.classList.contains(SPLASH_HIDDEN_CLASS)
    );
  }

  public leave(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.doc.removeEventListener('keydown', this.onKeyDown, true);
    this.doc.removeEventListener('keyup', this.onKeyUp, true);
    this.splash.removeEventListener('click', this.onTap);
    dismissSplash(this.doc);
    this.left();
  }
}

/**
 * Keys whose browser action would press, scroll or move the focus on the
 * page behind the logo page; other keys keep theirs (reload, zoom).
 */
const PAGE_KEYS: ReadonlySet<string> = new Set(['Tab']);

/**
 * Keeps a key from the game; its browser action too where that acts on the
 * page behind: the skip keys and {@link PAGE_KEYS}.
 */
function holdBack(event: KeyboardEvent): void {
  event.stopImmediatePropagation();
  if (isSkipKeyName(event.key) || PAGE_KEYS.has(event.key)) {
    event.preventDefault();
  }
}

function swallow(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

/**
 * Keeps the next release of `key` from the page: Space presses the
 * control in focus as it is let go of. A key pressed anew means it was let
 * go of, even where its release never reached the page.
 */
function keepRelease(doc: Document, key: string): void {
  const stop = (): void => {
    doc.removeEventListener('keyup', onKeyUp, true);
    doc.removeEventListener('keydown', onKeyDown, true);
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    if (event.key === key) {
      stop();
      swallow(event);
    }
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!event.repeat) {
      stop();
    }
  };
  doc.addEventListener('keyup', onKeyUp, true);
  doc.addEventListener('keydown', onKeyDown, true);
}
