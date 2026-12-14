/**
 * Every ad and consent script `index.html` loads on every page: Ezoic's
 * consent platform Gatekeeper, Ezoic's ad library and its command queue.
 */
export const AD_SCRIPTS_SELECTOR = 'script[data-ads]';

/**
 * Takes the ad and consent scripts out of the page, so a page without content
 * (the not-found page) shows no ads. Run during prerendering, it keeps them
 * out of that page's HTML; the AdSense account's meta tag stays.
 */
export function removeAdScripts(document: Document): void {
  document.querySelectorAll(AD_SCRIPTS_SELECTOR).forEach((script) => {
    script.remove();
  });
}
