/**
 * Ezoic's consent window, Gatekeeper (`index.html`). Its own floating
 * privacy button calls `ezCMP.generateCMPFromPrivacyCenter()`, a public
 * method Ezoic does not document; callers fall back where it is gone.
 */
interface GatekeeperCmp {
  generateCMPFromPrivacyCenter?: () => void;
}

/**
 * Opens Gatekeeper's consent window again, so the visitor can change or
 * withdraw each choice. False where Gatekeeper is missing (a blocked
 * script, a renamed method).
 */
export function reopenGatekeeper(
  window: (Window & { ezCMP?: GatekeeperCmp }) | null
): boolean {
  const cmp = window?.ezCMP;
  if (typeof cmp?.generateCMPFromPrivacyCenter !== 'function') return false;
  cmp.generateCMPFromPrivacyCenter();
  return true;
}
