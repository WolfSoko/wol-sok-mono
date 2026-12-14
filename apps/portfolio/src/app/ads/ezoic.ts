/**
 * The browser side of Ezoic on wolsok.de (#3466): the `ezstandalone` command
 * queue `index.html` sets up and `sa.min.js` runs, its slot event, and
 * Gatekeeper's privacy center.
 */

/** What `sa.min.js` offers once loaded; the stub in `index.html` has only `cmd`. */
export interface EzoicStandalone {
  cmd: Array<() => void>;
  showAds?: (...placeholderIds: number[]) => void;
  destroyPlaceholders?: (...placeholderIds: number[]) => void;
}

/** Gatekeeper's global, present only where its GDPR module loaded. */
export interface EzoicConsent {
  generateCMPFromPrivacyCenter?: () => void;
}

declare global {
  interface Window {
    ezstandalone?: EzoicStandalone;
    ezCMP?: EzoicConsent;
  }
}

/**
 * Ezoic's event once it stops trying a placeholder: `detail.filled` tells
 * whether an ad rendered (docs.ezoic.com, "Slot complete event").
 */
export const SLOT_COMPLETE_EVENT = 'ezSlotComplete';

export interface SlotComplete {
  placeholderId: number;
  filled: boolean;
}

/**
 * Queues `command` for `sa.min.js`, which runs the queue once loaded and
 * every later entry at once. The command gets the `ezstandalone` live at run
 * time, since `sa.min.js` replaces the stub.
 */
export function enqueueEzoic(
  window: Window,
  command: (ezoic: EzoicStandalone) => void
): void {
  window.ezstandalone ??= { cmd: [] };
  window.ezstandalone.cmd ??= [];
  window.ezstandalone.cmd.push(() => {
    if (window.ezstandalone) {
      command(window.ezstandalone);
    }
  });
}

/**
 * Opens Gatekeeper's privacy center, as its own floating button does. The
 * call is public but undocumented (chosen in request 2677), so a missing or
 * failing one reports `false` and the caller falls back to the privacy
 * policy.
 */
export function openPrivacySettings(window: Window): boolean {
  const open = window.ezCMP?.generateCMPFromPrivacyCenter;
  if (typeof open !== 'function') {
    return false;
  }
  try {
    open.call(window.ezCMP);
    return true;
  } catch {
    return false;
  }
}
