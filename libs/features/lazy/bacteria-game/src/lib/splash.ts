import { fullscreenElementOf } from './fullscreen';

/** The id of the loading screen an app may put into its index.html. */
export const SPLASH_ID = 'bacteria-game-splash';

/** The class on which the app's stylesheet fades the loading screen out. */
export const SPLASH_HIDDEN_CLASS = 'done';

/**
 * The class that makes the loading screen the logo page: its loading bar
 * and note hidden, since nothing loads any more.
 */
export const LOGO_PAGE_CLASS = 'logo-page';

/** How long the loading screen fades, in or out, in ms: the app's transition. */
export const SPLASH_FADE_MS = 400;

/** How long the logo page stays once it has faded in, in ms. */
export const LOGO_PAGE_HOLD_MS = 1_500;

/**
 * A tap or key this soon after the logo page came does not take it away:
 * it was on its way for the film the logo page follows - the second tap of
 * a double tap.
 */
export const LOGO_PAGE_GUARD_MS = 400;

/** The keys that take the logo page away, as they skip a film. */
const LEAVE_KEYS: ReadonlySet<string> = new Set(['Escape', 'Enter', ' ']);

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
 * Brings the loading screen back as the logo page (round logo and title,
 * no loading bar), over the stage the browser shows fullscreen too, holds it for {@link LOGO_PAGE_HOLD_MS}, then fades it
 * out and takes it away. A tap, or Escape, Enter or Space, takes it away
 * at once, after {@link LOGO_PAGE_GUARD_MS}; those keys reach nothing else
 * while it shows - the menu behind it must not be pressed unseen - and
 * neither does the release of the key that took it away. Resolves as it
 * starts to fade out, and at once where the page has no loading screen.
 */
export function showLogoPage(doc: Document): Promise<void> {
  const splash = doc.getElementById(SPLASH_ID);
  if (splash == null) {
    return Promise.resolve();
  }
  overStage(doc, splash);
  splash.classList.add(LOGO_PAGE_CLASS);
  splash.classList.remove(SPLASH_HIDDEN_CLASS);
  return new Promise((resolve) => {
    let guarded = true;
    const guard = setTimeout(() => (guarded = false), LOGO_PAGE_GUARD_MS);
    const hold = setTimeout(leave, SPLASH_FADE_MS + LOGO_PAGE_HOLD_MS);

    function leave(): void {
      clearTimeout(guard);
      clearTimeout(hold);
      doc.removeEventListener('keydown', onKeyDown, true);
      doc.removeEventListener('keyup', onKeyUp, true);
      splash?.removeEventListener('click', onTap);
      dismissSplash(doc);
      resolve();
    }

    function onKeyDown(event: KeyboardEvent): void {
      if (!isLeaveKey(event)) {
        return;
      }
      swallow(event);
      if (!guarded && !event.repeat) {
        keepRelease(doc, event.key);
        leave();
      }
    }

    function onKeyUp(event: KeyboardEvent): void {
      if (isLeaveKey(event)) {
        swallow(event);
      }
    }

    function onTap(event: Event): void {
      // Over the stage the tap is the logo page's, not the stage's.
      event.stopPropagation();
      if (!guarded) {
        leave();
      }
    }

    // Capturing on the document, ahead of the game's own key listeners.
    doc.addEventListener('keydown', onKeyDown, true);
    doc.addEventListener('keyup', onKeyUp, true);
    splash.addEventListener('click', onTap);
  });
}

/**
 * Moves the loading screen into the element the browser shows on the
 * screen, where there is one - the stage on a touch device: nothing
 * outside it is seen above it. Its styles go by its id, so they follow it.
 * It is laid out there before it fades in, or it would not fade.
 */
function overStage(doc: Document, splash: HTMLElement): void {
  const host = fullscreenElementOf(doc);
  if (host == null || splash.parentElement === host) {
    return;
  }
  host.append(splash);
  splash.getBoundingClientRect();
}

function isLeaveKey(event: KeyboardEvent): boolean {
  return (
    LEAVE_KEYS.has(event.key) &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  );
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
