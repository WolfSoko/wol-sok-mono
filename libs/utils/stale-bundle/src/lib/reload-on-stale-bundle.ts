import {
  KeyValueStorage,
  readStored,
  tabStorage,
  writeStored,
} from '@wolsok/utils-browser-storage';

/**
 * How long a reload counts as recent by default: a second failure in it
 * is real. An app whose start takes longer passes a longer `guardMs`.
 */
export const RELOAD_GUARD_MS = 10_000;
const RELOAD_KEY = 'reloaded-for-stale-bundle';

/**
 * The browser's rejections of an `import()` whose file is gone: Chrome's
 * "Failed to fetch dynamically imported module", Firefox's "error loading
 * dynamically imported module" and Safari's "Importing a module script
 * failed".
 */
const MISSING_MODULE =
  /dynamically imported module|Importing a module script failed/i;

/**
 * Angular's error for a `@defer` block whose chunk failed to load and that
 * has no `@error` block (`NG0750`, DEFER_LOADING_FAILED). A production
 * build drops the browser's reason from it, so the code is all there is.
 */
const DEFER_LOADING_FAILED = /^NG0750\b/;

/** A failed load: a router `NavigationError` is one. */
export interface FailedLoad {
  /** What the load threw. */
  error: unknown;
  /**
   * The URL to reload at, which then loads the new release's file; the
   * page's own URL where there is none.
   */
  url?: string;
}

/** The part of the browser's `location` a reload takes. */
export type ReloadingLocation = Pick<Location, 'href' | 'assign' | 'reload'>;

/** What the reload depends on - the browser's own unless a spec says. */
export interface StaleBundleReloadDeps {
  /** Keeps the guard against a reload loop: the tab's `sessionStorage`. */
  storage: KeyValueStorage | undefined;
  reload: (url?: string) => void;
  /** How long after a reload another failure stays an error. */
  guardMs: number;
  now: number;
  online: boolean;
}

/**
 * True for the error a browser throws when a lazily loaded bundle is gone,
 * as after a release: its old hashed files are replaced, while this tab
 * still knows only their names. Also true for Angular's error of a
 * `@defer` block whose chunk failed to load.
 */
export function isStaleBundleError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return MISSING_MODULE.test(message) || DEFER_LOADING_FAILED.test(message);
}

/**
 * Loads `url` anew in the page, or the page itself without one. The page's
 * own URL, relative (a router's) or absolute, is reloaded, since assigning
 * a URL with a hash only jumps to it.
 */
export function openAnew(location: ReloadingLocation, url?: string): void {
  if (url === undefined || new URL(url, location.href).href === location.href) {
    location.reload();
  } else {
    location.assign(url);
  }
}

/**
 * A load that failed on a bundle that is gone reloads the page at its URL
 * once, which fetches the new release's file names. A second failure soon
 * after is a real error and stays one; so does any failure while offline,
 * or where the guard against a reload loop cannot be kept.
 */
export function reloadOnStaleBundle(
  { error, url }: FailedLoad,
  deps: Partial<StaleBundleReloadDeps> = {}
): void {
  const {
    storage = tabStorage(),
    reload = (target?: string) => openAnew(location, target),
    guardMs = RELOAD_GUARD_MS,
    now = Date.now(),
    // Only a browser that says so is offline; a runtime without the flag is not.
    online = typeof navigator === 'undefined' || navigator.onLine !== false,
  } = deps;
  // Offline, the reload fails as well and only loses the page.
  if (!online || !isStaleBundleError(error)) {
    return;
  }
  const last = readStored(RELOAD_KEY, storage);
  if (last !== null && now - Number(last) < guardMs) {
    return;
  }
  // Without the guard a reload could repeat on every page load.
  if (writeStored(RELOAD_KEY, String(now), storage) !== 'stored') {
    return;
  }
  reload(url);
}
