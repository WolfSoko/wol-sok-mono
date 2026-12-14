# Spec #3467: set up Ezoic ads on rollapolla.com

Issue: [#3467](https://github.com/WolfSoko/wol-sok-mono/issues/3467). The same setup for wolsok.de is [#3466](https://github.com/WolfSoko/wol-sok-mono/issues/3466); its decisions apply here where they fit.

## Goal

rollapolla.com (`apps/rollapolla-analog`) shows Ezoic ads through Ezoic's JavaScript integration, with Ezoic's Gatekeeper as the site's only consent banner, an `ads.txt` from Ezoic's ads.txt manager, and a privacy policy that describes it. AdSense and RollaPolla's own consent banner go.

## Today

- AdSense auto ads (no fixed spots) load only after a yes in RollaPolla's own banner (`core/consent/`: `SiteConsent` over two `StoredConsent`s, purposes `statistics` and `ads`, keys `rap-analytics-consent` and `rap-ads-consent`), set up by `provideAdSense()` in `main.ts` (browser, production).
- `index.html` carries `<meta name="google-adsense-account">` for AdSense's site check.
- Usage statistics: Firebase Analytics (GA4 `G-6ZM8TB6QCY`) through `@wolsok/shared-analytics`, consent kept by `StoredConsent` under `rap-analytics-consent`.
- The footer's "Privacy settings" button (`rap-consent-settings`) reopens RollaPolla's banner; the privacy policy (`pages/privacy.page.html`) describes GA (section 5), AdSense (section 6) and the choices (section 7).
- `https://rollapolla.com/ads.txt` answers 404. `https://srv.adstxtmanager.com/19390/rollapolla.com` already answers 200 with Ezoic's seller lines (`ezoic.ai … DIRECT`, Google, media.net and others).

## Non-goals

- Nothing in the owner's Ezoic account, Google MCM, DNS or Firebase console is changed by this work; those are manual steps below.
- No Ezoic analytics (`ezoicanalytics.com/analytics.js`, "Big Data Analytics").
- No ads inside a poll a visitor fills in (vote form, results, chat).
- No change to the legal notice (`/impressum`) or to `shared-legal`.
- wolsok.de and the bacteria game are untouched (#3466 covers wolsok.de).

## Decisions

1. **Integration: Ezoic JavaScript tags** (owner, #3466). Hosting and DNS stay on Firebase Hosting.
2. **Ezoic replaces AdSense at once** (owner, #3466, request 2670; manager, request 2675 Q5): the AdSense code (`core/consent/ad-consent.ts`, `provideAdSense()`) and the `google-adsense-account` meta tag go in this PR. The site shows no ads until Ezoic and Google MCM approve it.
3. **Gatekeeper is the only consent banner** (owner, #3466). Its tags go first in `<head>` of `index.html`, which Analog renders on the server for every page, so they are in the SSR HTML and load before anything else, as Ezoic requires:
   ```html
   <script
     data-cfasync="false"
     src="https://cmp.gatekeeperconsent.com/min.js"
   ></script>
   <script
     data-cfasync="false"
     src="https://the.gatekeeperconsent.com/cmp.min.js"
   ></script>
   <script async src="//www.ezojs.com/ezoic/sa.min.js"></script>
   <script>
     window.ezstandalone = window.ezstandalone || {};
     ezstandalone.cmd = ezstandalone.cmd || [];
   </script>
   ```
   RollaPolla's banner (`ConsentBannerComponent`), `SiteConsent` and `AD_CONSENT` go. On the first load after the release the site deletes the old keys `rap-ads-consent` and `rap-analytics-consent` once, so no stale choice remains on the device.
4. **Google Analytics follows Gatekeeper's consent** (owner, request 2676, option a): GA starts only once Gatekeeper's TCF choice is final (`eventStatus` `tcloaded` or `useractioncomplete`), `gdprApplies` is true, and the visitor consented to Google (TCF vendor 755) and to purposes 1 (store and access information on a device) and 8 (measure content performance). Where Gatekeeper asks nothing (`gdprApplies` false) or no CMP answers (script blocked), GA stays off. A later withdrawal in Gatekeeper (`useractioncomplete` without those consents) stops GA as a withdrawal in the old banner did: collection off, GA cookies deleted.
   - In `@wolsok/shared-analytics` the consent becomes a parameter: `FirebaseAnalyticsOptions.consent` is a factory `(apply) => ConsentSource` instead of `storageKey`. `storedConsent(key)` keeps today's behaviour (the bacteria game passes it); `tcfConsent({ vendor, purposes })`, new in the lib, reads `window.__tcfapi` (IAB TCF v2.2, nothing Ezoic-specific). `ConsentPrompt.asking` of a TCF source is always false: the CMP asks, not the app.
5. **Privacy settings link** (owner, request 2677, option a, on both sites): the footer keeps a "Privacy settings" link (`PrivacySettingsLinkComponent`, replacing `rap-consent-settings`). It calls `window.ezCMP.generateCMPFromPrivacyCenter()` where Gatekeeper defines it — the public method Gatekeeper's own floating privacy button calls (`the.gatekeeperconsent.com/v2/cmp.js`), not documented by Ezoic — and otherwise navigates to `/privacy#choices`. Gatekeeper's floating button stays. wolsok.de ([#3466](https://github.com/WolfSoko/wol-sok-mono/issues/3466)) uses the same approach.
6. **ads.txt in one step** (manager, request 2675 Q3): the condition of #3466's two-step plan (the manager URL answers 200) already holds, so `firebase.rollapolla-analog.json` gets a Hosting redirect `/ads.txt` → `https://srv.adstxtmanager.com/19390/rollapolla.com` (301). Firebase applies `redirects` before `rewrites`, so the SSR function never sees the path. No own `ads.txt` file.
7. **Placements** (owner, request 2679): three spots, placeholder ids 101, 102 and 103 until the owner reads the real ones from the dashboard: **101** on the home page below the "Hottest polls" section; **102** on `/polls` between the search field and the poll list (the list scrolls endlessly, so a spot below it would rarely be seen); **103** on a poll page below the poll card (question, vote, results) and above the lobby chat, never inside either. No ads on the privacy policy, legal notice, My polls, admin and the not-found page. Each placement is an `<aside>` wrapper with a reserved `min-height` around an empty `<div id="ezoic-pub-ad-placeholder-N">` (nothing on that div, as Ezoic requires); the wrapper hides itself when Ezoic reports the slot done without fill (`ezSlotComplete`, `filled: false`). Placeholder ids are named constants in one file (`core/ads/ad-placements.ts`).
8. **Ezoic calls in the SPA** live in one service, `EzoicAds` (`core/ads/ezoic-ads.ts`, browser only, provided in `main.ts` for production like the analytics): a placement component registers its id when it renders and unregisters it when destroyed (`ezstandalone.destroyPlaceholders(id)`); after each page view (a `NavigationEnd` to a new path, once the new route rendered; a navigation that changes only the query or the hash, such as the search on `/polls`, is none) the service calls `ezstandalone.showAds()` once for all placeholders in the page, as Ezoic documents for page changes. It is created at start, so it sees the first navigation even where a placement appears only later. Every call goes through `ezstandalone.cmd.push`, so nothing breaks while `sa.min.js` is still loading or blocked. On the server, in development and in e2e the placements render their wrapper without calling Ezoic.
9. **Development and e2e**: `index.html` is the same in every mode, so the tags load there too. The Playwright specs block the Gatekeeper and Ezoic hosts (`page.route` in a shared fixture), so e2e runs stay offline-stable and see no banner; one e2e check reads the SSR HTML of `/` and asserts the four tags lead `<head>`.
10. **Privacy policy** (manager, request 2675 Q6; the owner approves the final wording in the spec-and-plan request, as on wolsok.de, request 2673): section 3 drops the stored consent answers; section 5 says GA runs only with consent given in Gatekeeper; section 6 becomes "Ads (Ezoic)" with our own description and Ezoic's required "Ezoic Services" wording (from `https://g.ezoic.net/privacy/rollapolla.com`); section 7 describes Gatekeeper, the footer link and its floating button. Full text in the plan's appendix and in the spec request.

## Acceptance

1. `curl -sI https://rollapolla.com/ads.txt` after the deploy answers 301 with `location: https://srv.adstxtmanager.com/19390/rollapolla.com`, and following it yields Ezoic's seller list (`ezoic.ai, a036e7639b0051e491f9e5925d9ac548, DIRECT`). A spec of `firebase.rollapolla-analog.json` keeps the redirect.
2. The server-rendered HTML of `/`, `/polls` and a poll page has the Gatekeeper, `sa.min.js` and `ezstandalone` tags as the first scripts of `<head>`, in that order, and no `ezoicanalytics`, no `adsbygoogle`, no `google-adsense-account`.
3. No AdSense code is left in the app (`grep -ri --exclude='*.spec.ts' 'adsense\|adsbygoogle\|ca-pub' apps/rollapolla-analog/src apps/rollapolla-analog/index.html` is empty; the specs name them only to check they are gone), and RollaPolla's own banner is gone.
4. `tcfConsent` (unit, with a fake `__tcfapi`): grants only for a final event with `gdprApplies` true, vendor 755 and purposes 1 and 8; denies for `gdprApplies` false, for a missing vendor or purpose, and on a later `useractioncomplete` that withdraws them; stays undecided while no CMP answers. `FirebaseAnalytics` loads no SDK before a grant (existing specs, rerun with `storedConsent`).
5. The old keys `rap-ads-consent` and `rap-analytics-consent` are removed on the first browser load (unit).
6. The footer's "Privacy settings" link calls `ezCMP.generateCMPFromPrivacyCenter()` when defined and otherwise leads to `/privacy#choices` (unit).
7. Placements: 101 on `/`, 102 on `/polls`, 103 on a poll page, each only on its page, never inside the vote form, results or chat; `EzoicAds` calls `showAds()` once per page view (a new path, not a query-only change) after render and `destroyPlaceholders` for a placement that leaves (unit with a fake `ezstandalone`); nothing calls Ezoic on the server.
8. The privacy page renders the approved text (spec of `privacy.page`).
9. Lighthouse (`rollapolla-analog:lighthouse`, report-only) for `/` and `/polls`: the PR lists the numbers before and after as CI measures them, with Ezoic's scripts loading (CI blocks nothing), and once more with Ezoic's hosts blocked (`blockedUrlPatterns` for `gatekeeperconsent.com`, `ezojs.com`, `ezoic.net`, `ezodn.com` in the runner's `settings`), where RollaPolla's own code must stay within `main`'s numbers. The cost of the third-party scripts (LCP, TBT, bytes) is listed, not gated. (Amended after review in #3470: the first draft assumed CI blocks the scripts.)
10. `nx affected -t lint,lint-templates,test,typecheck-specs,build` and the rollapolla e2e are green.

## Manual steps for the owner

1. Ezoic dashboard: add rollapolla.com (or apply to the Incubator if the site is below Ezoic's traffic bar), integration type **JavaScript**.
2. EzoicAds → Ad Transparency → Ads.txt: integration JavaScript, Verify once the redirect is live.
3. EzoicAds → Ad Transparency → Google MCM: send the invite, accept it from Google's email, wait for approval.
4. EzoicAds → Ad Locations → Placeholders: create placeholders 101 (home), 102 (browse) and 103 (poll page), or tell the session the ids the dashboard gave, so `core/ads/ad-placements.ts` matches.
5. Settings → Privacy → Consent Management: enable GDPR (Gatekeeper), not "third-party CMP"; check that Google (vendor 755) is on the vendor list; Clear Consent Cache after changes.
6. Settings → Privacy → Privacy Policy: save `https://rollapolla.com/privacy` as the policy URL.
7. Google AdSense: remove rollapolla.com from the AdSense sites once Ezoic serves.

## Open questions

- The real placeholder ids: the owner reads them from the dashboard; until then 101, 102 and 103 ship, and a later change touches only `core/ads/ad-placements.ts`.
- `generateCMPFromPrivacyCenter` is undocumented; if Ezoic renames it, the link falls back to the privacy page. Whether to ask Ezoic support for a documented call is left to the owner.
