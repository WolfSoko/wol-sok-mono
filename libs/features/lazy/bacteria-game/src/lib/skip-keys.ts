/**
 * A tap or key this soon after a film came up does not skip it: it was on
 * its way before there was a film to skip. And for as long after a film
 * left the screen, a tap or key does not reach what lay under it: the
 * second tap of a double tap was meant for the film - nor the logo page
 * that follows the intro.
 */
export const FILM_SKIP_GUARD_MS = 400;

/**
 * The keys that skip a film, as its tap does, and take the logo page after
 * the intro away: Escape, Enter and Space.
 */
const SKIP_KEYS: ReadonlySet<string> = new Set(['Escape', 'Enter', ' ']);

/** True for a key that skips, pressed alone. */
export function isSkipKey(event: KeyboardEvent): boolean {
  return isSkipKeyName(event.key) && !hasModifier(event);
}

/** True for the name of a key that skips, with or without a modifier. */
export function isSkipKeyName(key: string): boolean {
  return SKIP_KEYS.has(key);
}

/** True while Control, Meta or Alt is held: a shortcut, not a skip. */
export function hasModifier(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.metaKey || event.altKey;
}
