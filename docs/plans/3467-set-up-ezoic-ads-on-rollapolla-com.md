# Plan #3467: set up Ezoic ads on rollapolla.com

Spec: [docs/specs/3467-set-up-ezoic-ads-on-rollapolla-com.md](../specs/3467-set-up-ezoic-ads-on-rollapolla-com.md). One PR, `Closes #3467`, branch `3467-ezoic-rollapolla`. Each task is test first and ends in its own commit; before each commit `npx nx format:write` on the touched files and `npx nx affected -t lint,lint-templates`.

## 1. Consent as a parameter of Firebase Analytics

- Files: `libs/shared/analytics/src/lib/consent.ts` (`ConsentSource extends ConsentPrompt` with `restore()`, `ConsentFactory = (apply) => ConsentSource`), `stored-consent.ts` (`storedConsent(key): ConsentFactory`), `firebase-analytics.ts` (`FirebaseAnalyticsOptions.consent` replaces `storageKey`), `index.ts`; callers `apps/bacteria-game-remote/src/app/analytics/analytics.ts`, `apps/rollapolla-analog/src/app/core/analytics/google-analytics.ts` pass `storedConsent(<their key>)`; `libs/shared/analytics/README.md`.
- Tests: `firebase-analytics.spec.ts` switches to `consent: storedConsent(STORAGE_KEY)` and passes unchanged; a new case drives a fake `ConsentSource` (grant, withdraw) to show the class follows any source.
- Commit: `refactor(shared-analytics): take the consent source as an option`.

## 2. TCF consent source

- Files: `libs/shared/analytics/src/lib/tcf-consent.ts` (`tcfConsent({ vendor, purposes }): ConsentFactory`: `restore()` registers `__tcfapi('addEventListener', 2, …)`, decides on `tcloaded`/`useractioncomplete` only, `gdprApplies` false or missing consents → `denied`; `asking` always false; `ask()` and `decide()` do nothing, since the CMP asks), `index.ts`.
- Tests: `tcf-consent.spec.ts` with a fake `__tcfapi`: grant for vendor 755 + purposes 1, 8; deny for `gdprApplies` false, missing vendor, missing purpose; undecided for `cmpuishown` and while `__tcfapi` is missing; a later withdrawal (`useractioncomplete`) applies `denied`; `success` false is ignored.
- Commit: `feat(shared-analytics): add a consent source that reads the IAB TCF API`.

## 3. ads.txt redirect

- Files: `firebase.rollapolla-analog.json` (`redirects: [{ source: '/ads.txt', destination: 'https://srv.adstxtmanager.com/19390/rollapolla.com', type: 301 }]`), `apps/rollapolla-analog/src/firebase-deploy.spec.ts`.
- Tests: the spec reads the config and expects exactly that redirect and no `ads.txt` in `src/public`.
- Commit: `feat(rollapolla-analog): redirect ads.txt to Ezoic's ads.txt manager`.

## 4. Gatekeeper and Ezoic tags, AdSense out

- Files: `apps/rollapolla-analog/index.html` (the four tags first in `<head>`, meta tag and its comment removed); delete `core/consent/ad-consent.ts` and its spec; `src/main.ts` drops `provideAdSense()`; e2e fixture `e2e/fixture/third-party.fixture.ts` blocks `*.gatekeeperconsent.com`, `*.ezojs.com`, `*.ezoic.net` with `page.route` and every spec takes it; `e2e/home.spec.ts` gets a check of the SSR HTML head (request, not page).
- Tests: `src/index-html.spec.ts` (new) parses `index.html` and expects the four scripts as the first `<head>` scripts in order, no `ezoicanalytics`, `adsbygoogle`, `google-adsense-account`.
- Commit: `feat(rollapolla-analog): load Ezoic's Gatekeeper and header script, drop AdSense`.

## 5. Statistics on Gatekeeper's consent, own banner out

- Files: `core/analytics/google-analytics.ts` (`consent: tcfConsent({ vendor: GOOGLE_TCF_VENDOR, purposes: ANALYTICS_TCF_PURPOSES })` with named constants); delete `core/consent/site-consent.ts`, `consent-banner.component.ts`, `consent-settings.component.ts` and their specs; `core/consent/forget-old-consent.ts` (removes `rap-ads-consent`, `rap-analytics-consent` through `@wolsok/utils-browser-storage`, called once in the browser by an environment initializer in `main.ts`); `core/consent/privacy-settings-link.component.ts` (`rap-privacy-settings-link`: an `<a href="/privacy#choices">` whose click calls `window.ezCMP.generateCMPFromPrivacyCenter()` and prevents the navigation only when that method exists); `app.component.ts` footer uses it, the banner tag goes; `pages/privacy.page.ts` imports.
- Tests: `forget-old-consent.spec.ts`; `privacy-settings-link.component.spec.ts` (with and without `ezCMP`); `google-analytics.spec.ts` adapted (no stored key; the TCF parameters); `app.component` and `privacy.page` specs updated for the removed banner.
- Commit: `feat(rollapolla-analog): ask consent only through Gatekeeper`.

## 6. Ad placements

- Files: `core/ads/ad-placements.ts` (`AD_PLACEMENTS`: home 101, browse 102, poll 103, as decided on request 2679), `core/ads/ezoic-ads.ts` (`EzoicAds`: `register(id)`/`unregister(id)`, `showAds()` once per page view (a `NavigationEnd` to a new path; query-only changes are none) after render via `afterNextRender`, all through `ezstandalone.cmd.push`; a no-op `EzoicAds` where not provided), `core/ads/provide-ezoic-ads.ts` (browser, production, in `main.ts`), `core/ads/ad-slot.component.ts` (`rap-ad-slot [placement]`: `<aside class="ad-slot">` with reserved `min-height`, the empty placeholder div, hides on `ezSlotComplete` with `filled: false`); the three pages: `pages/rollapolla-welcome.component.html` (below the "Hottest polls" section), `pages/polls.page.ts` (between search field and list), `pages/poll/[pollId].page.ts` (after the poll card, before the chat's `@defer`).
- Tests: `ezoic-ads.spec.ts` with a fake `window.ezstandalone` (one `showAds()` per navigation, `destroyPlaceholders(id)` on unregister, nothing before the queue exists); `ad-slot.component.spec.ts` (placeholder id, hides on an unfilled `ezSlotComplete` for its id only, ignores others); page specs assert the slot sits outside `rap-poll-vote` and `rap-poll-chat`.
- Commit: `feat(rollapolla-analog): show Ezoic ads in three placements`.

## 7. Privacy policy and docs

- Files: `pages/privacy.page.html` (text below), `pages/privacy.page.spec.ts`; `docs/analytics.md` (RollaPolla consent now Gatekeeper/TCF), root `CLAUDE.md` (Analytics and SEO paragraphs that name `provideAdSense`, `SiteConsent` and the banner).
- Tests: the privacy spec checks the sections' ids, the Ezoic wording and the absence of AdSense.
- Commit: `docs(rollapolla-analog): describe Ezoic and Gatekeeper in the privacy policy`.

## 8. Checks before the PR

- `npx nx affected -t lint,lint-templates,test,typecheck-specs,build` (background, output to scratch), `npx nx run rollapolla-analog:e2e`, `npx nx run rollapolla-analog:lighthouse` before and after (numbers into the PR body), a browser load of the built site with the scripts allowed for the tags' transfer size.
- The PR lists every acceptance point with its result, shows `curl` of the manager file (200, seller lines), and names the manual steps for the owner.

## Appendix: privacy policy text (for approval)

Changes to `pages/privacy.page.html`; sections 1, 2, 4, 8, 9 and 10 stay as they are, "Last updated" becomes the release date.

**Introduction**, the sentence on consent becomes:

> Usage statistics (Google Analytics) run only if you agree, and ads are shown by Ezoic; you decide in the consent window of Ezoic's Gatekeeper and can change your mind at any time with “Privacy settings” at the bottom of every page. RollaPolla sells no data.

**3. Storage on your device**, the second list item is replaced by:

> - your choices in the consent window (section 7), which Ezoic's Gatekeeper stores in a cookie (“euconsent-v2”) and in local storage.

and the closing paragraph becomes:

> The storage for votes and sign-in is strictly necessary for the service you asked for (§ 25(2) no. 2 TDDDG); storing your consent choices is strictly necessary to respect them. RollaPolla sets no cookies of its own; Google Analytics, Ezoic and its partners set theirs as described in sections 5 and 6. You can delete all of it at any time by clearing the stored data of rollapolla.com in your browser's site settings.

**5. Usage statistics (Google Analytics), only with your consent**, the first paragraph becomes:

> If you agree to usage statistics, RollaPolla uses Google Analytics (provider: Google Ireland Limited, address as in section 2) to see which pages and features are used, so we can improve them. You give this consent in the consent window (section 7): RollaPolla starts Google Analytics only once you have agreed there to Google as a vendor and to the purposes “Store and/or access information on a device” and “Measure content performance”. Without that consent, and wherever the consent window does not ask (outside the EU, the EEA and the UK), the site loads nothing from Google Analytics and sends nothing there.

The rest of section 5 stays; its last sentence of the third paragraph becomes “What you do before you decide is kept in memory only and sent once you agree; if you do not agree, it is dropped.”

**6. Ads (Ezoic)** replaces the AdSense section:

> RollaPolla shows ads through Ezoic Inc., 6023 Innovation Way, Carlsbad, CA 92009, USA (“Ezoic”). For this, every page loads Ezoic's consent window (Gatekeeper, from gatekeeperconsent.com) and Ezoic's ad script (from ezojs.com). Ezoic and its advertising partners receive your IP address and details of your browser and device, and the page you are on, so ads can be delivered and counted. Whether they may also store information on your device and choose ads by your interests is up to you in the consent window: if you do not agree, you see non-personalised ads. In the EU, the EEA and the UK, Gatekeeper asks before anything is stored; it is a consent management platform of the IAB Transparency and Consent Framework, so your choices reach the advertising partners as a consent string. Legal basis: your consent (Art. 6(1)(a) GDPR, § 25(1) TDDDG) for what is stored on your device and for personalised ads; for delivering non-personalised ads and preventing ad fraud, our legitimate interest in financing the site (Art. 6(1)(f) GDPR). Ezoic processes data in the USA; Ezoic Inc. is certified under the EU-US Data Privacy Framework, so the transfer relies on the European Commission's adequacy decision (Art. 45 GDPR). Some of its partners process data in other third countries; where no adequacy decision applies, the transfer relies on standard contractual clauses (Art. 46(2)(c) GDPR).
>
> Ezoic's own wording on its services:
>
> _(the “Ezoic Services” text from `https://g.ezoic.net/privacy/rollapolla.com`, verbatim, with its four links: allaboutcookies.org, youradchoices.com, ezoic.com/privacy, ezoic.com/privacy-policy/advertising-partners)_
>
> This website uses the services of Ezoic Inc. (“Ezoic”), including to manage third-party interest-based advertising. Ezoic may employ a variety of technologies on this website, including tools to serve content, display advertisements and enable advertising to visitors of this website, which may utilize first and third-party cookies. A cookie is a small text file sent to your device by a web server that enables the website to remember information about your browsing activity. First-party cookies are created by the site you are visiting, while third-party cookies are set by domains other than the one you're visiting. Ezoic and our partners may place third-party cookies, tags, beacons, pixels, and similar technologies to monitor interactions with advertisements and optimize ad targeting. Please note that disabling cookies may limit access to certain content and features on the website, and rejecting cookies does not eliminate advertisements but will result in non-personalized advertising. You can find more information about cookies and how to manage them [here](https://allaboutcookies.org/).
>
> The following information may be collected, used, and stored in a cookie when serving personalized ads: IP address; operating system type and version; device type; language preferences; web browser type; email (in a hashed or encrypted form).
>
> Ezoic and its partners may use this data in combination with information that has been independently collected to deliver targeted advertisements across various platforms and websites. Ezoic's partners may also gather additional data, such as unique IDs, advertising IDs, geolocation data, usage data, device information, traffic data, referral sources, and interactions between users and websites or advertisements, to create audience segments for targeted advertising across different devices, browsers, and apps. You can find more information about interest-based advertising and how to manage them [here](https://youradchoices.com/).
>
> You can view Ezoic's privacy policy [here](https://ezoic.com/privacy/), or for additional information about Ezoic's advertising and other partners, you can view Ezoic's advertising partners [here](https://www.ezoic.com/privacy-policy/advertising-partners/).

**7. Changing your choices** becomes:

> “Privacy settings” at the bottom of every page, and the link here, open Ezoic's consent window again; after your first choice a small privacy button in a corner of the page does the same. There you can agree to or withdraw each purpose and each vendor on its own, with effect for the future (Art. 7(3) GDPR). When you withdraw the consent for Google Analytics, the site stops sending usage statistics and deletes the cookies of Google Analytics on rollapolla.com. If the consent window cannot open, for example because a blocker stops it, allow gatekeeperconsent.com in the blocker and reload the page. To start over with your choices, clear the stored data of rollapolla.com in your browser's site settings: the window then asks again on your next visit. Cookies that ad partners keep on their own domains are managed with them, for example in [Google's ad settings](https://myadcenter.google.com/) or at [youradchoices.com](https://youradchoices.com/).
>
> _(followed by the “Privacy settings” link)_
