import { AD_SCRIPTS_SELECTOR, removeAdScripts } from './ad-script';

describe('removeAdScripts', () => {
  afterEach(() => {
    document.head.innerHTML = '';
  });

  it('takes every ad and consent script out of the head and keeps the rest', () => {
    document.head.innerHTML = `
      <script data-cfasync="false" src="https://cmp.gatekeeperconsent.com/min.js" data-ads></script>
      <script data-ads>window.x = 1;</script>
      <script>window.theme = 1;</script>
      <meta name="google-adsense-account" content="ca-pub-1" />`;

    removeAdScripts(document);

    expect(document.head.querySelectorAll(AD_SCRIPTS_SELECTOR)).toHaveLength(0);
    expect(document.head.querySelectorAll('script')).toHaveLength(1);
    expect(
      document.head.querySelector('meta[name="google-adsense-account"]')
    ).not.toBeNull();
  });
});
