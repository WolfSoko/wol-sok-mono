# Spec #3466: Set up Ezoic ads on wolsok.de

Issue: [#3466](https://github.com/WolfSoko/wol-sok-mono/issues/3466)

## Goal

wolsok.de (the `portfolio` app) shows ads through Ezoic instead of Google AdSense. Ezoic's own IAB TCF consent platform, Gatekeeper, asks EU visitors before any ad loads; a footer link reopens it. The privacy policy names Ezoic. `/ads.txt` can be handed to Ezoic's ads.txt manager by a CloudFront redirect, switched on in a second step once Ezoic has registered the site.

The work comes in two steps of this issue (G9), each its own PR with "Part of #3466":

- **Step 1** (this spec's build): Ezoic scripts, consent, placements, footer link, privacy policy, the redirect option in `@wolsok/spa-cdk-stack` (switched off for the portfolio).
- **Step 2**: switch the `/ads.txt` redirect on and drop the static `ads.txt`, once `https://srv.adstxtmanager.com/19390/wolsok.de` answers 200 and lists the `google.com, pub-6346271540341424, DIRECT, f08c47fec0942fa0` line. Today it answers 404.

## Non-goals

- movepath.app: its setup runs in wolfsoko-org/pushup-stats-service#1840.
- The experiment sites (fourier-analysis.wolsok.de, shader-examples.wolsok.de), angularexamples.wolsok.de, RollaPolla and Bacteria Wars: none of them gets Ezoic.
- Ezoic's nameserver or Cloudflare integration; DNS, Route 53 and CloudFront stay as they are.
- Ezoic's analytics script (`ezoicanalytics.com/analytics.js`).
- A provider port with several adapters as in movepath (#1052): wolsok.de has one network, so the Ezoic code is small and direct. A second network would be the moment to extract a port.
- The owner's Ezoic dashboard, Google MCM and the AdSense mediation link: owner steps, listed below.
- `app-ads.txt` (AdMob for the Bacteria Wars app): stays a static file with the Google line.

## Decisions

Decided with the manager and the owner in requests 2669, 2670, 2672, 2673, 2674 and 2678 (approval with conditions), and 2677 (footer link, shared with RollaPolla #3467).

### D1: JavaScript integration, scripts in the static head

Ezoic's JavaScript (standalone) integration. `apps/portfolio/src/index.html` carries, as the first scripts of the head and before the inline theme script:

```html
<script
  data-cfasync="false"
  src="https://cmp.gatekeeperconsent.com/min.js"
  data-ads
></script>
<script
  data-cfasync="false"
  src="https://the.gatekeeperconsent.com/cmp.min.js"
  data-ads
></script>
<script async src="https://www.ezojs.com/ezoic/sa.min.js" data-ads></script>
<script data-ads>
  window.ezstandalone = window.ezstandalone || {};
  ezstandalone.cmd = ezstandalone.cmd || [];
</script>
```

- Why static: the pages are prerendered, and Ezoic requires the consent scripts in the first HTML response, not delayed, so nothing personal is processed before consent. Injecting them from Angular would load them late. `data-cfasync="false"` stays before `src`, as Ezoic asks.
- Why not `@ezoic/angular-sdk`: it is not on npm (a tarball built from GitHub), and its `provideEzoic()` injects the same tags from Angular at runtime, after the first HTML.
- The scripts use `https:` instead of Ezoic's protocol-relative `//`, since the site is HTTPS only.
- `data-ads` marks every ad and consent script, so one selector finds them (D4).

### D2: AdSense goes, the account stays

The AdSense script (`adsbygoogle.js`) leaves `index.html`, and with it Google's consent banner (only one CMP may run, and other networks' ad code breaks Ezoic). Kept: the `google-adsense-account` meta tag (site ownership for the AdSense account) and the `google.com` line in `ads.txt` and `app-ads.txt`. AdSense may compete for the slots through Ezoic mediation once the owner links it. Accepted by the owner (request 2670): no ads on wolsok.de for days to weeks until Ezoic and Google MCM approve the site.

### D3: Gatekeeper is the only consent platform; footer link

- Gatekeeper's dialog appears for visitors in the EU, EEA, UK and where the country is unknown (Ezoic's geo lookup); the owner enables GDPR in the dashboard.
- The footer of every page gets a link "Privacy settings" / "Datenschutz-Einstellungen" to `/privacy#ads`. A click calls `window.ezCMP.generateCMPFromPrivacyCenter()`, the call behind Gatekeeper's own privacy button, and stays on the page; where that call is missing or fails (outside Gatekeeper's GDPR regions, blocked, not loaded) the link leads to the privacy policy's ads section with a full load. The call is public but undocumented (Ezoic's setup assistant names no documented one); the owner chose it with this fallback in request 2677, for this site and RollaPolla alike. Gatekeeper's own floating privacy button stays.
- The portfolio reads no consent itself: Ezoic reads the TC string. So movepath's pitfall (the stub reports `gdprApplies: false` before the geo lookup) does not apply here.

### D4: No ad or consent scripts on the not-found page

As today for AdSense: `SeoService` removes every `script[data-ads]` from a `noindex` page, so the prerendered `404/index.html` carries none (`removeAdScripts` in `src/app/ad-script.ts`, renamed from `removeAdScript`). The not-found page keeps its plain `href` home, which brings the scripts back with a full load.

### D5: Placements

An `AdPlaceholderComponent` (`<wolsok-ad-placeholder [placeholderId]="…" />`, `src/app/ads/`) renders `<div id="ezoic-pub-ad-placeholder-<id>">` and, in the browser only (`afterNextRender`), pushes `ezstandalone.showAds(<id>)` onto `ezstandalone.cmd`; on destroy it pushes `ezstandalone.destroyPlaceholders(<id>)`. One placeholder per page, so the per-component call is Ezoic's "one `showAds` per page", and a client-side navigation shows the new page's placeholder and destroys the old one once its view is gone. Commands run against the live `window.ezstandalone`, which `sa.min.js` replaces when it loads.

Places (request 2674):

| Place        | Where                                                                                        | Placeholder id |
| ------------ | -------------------------------------------------------------------------------------------- | -------------- |
| Home         | between the "Open source" and the "Blog" sections                                            | `101`          |
| Blog article | in `BlogArticleComponent`, after the article text, above the back and call-to-action buttons | `102`          |

No ads on career, the blog list, privacy, impressum and the not-found page. The ids live in one constant (`src/app/ads/placeholder-ids.ts`). 101 and 102 are Ezoic's usual default ids, shipped by the owner's choice (request 2674); a small PR corrects them once the owner reads the real ids in the dashboard.

The placeholder div gets no size, as Ezoic asks. Its host reserves 250px against layout shift (condition of the approval, request 2678) and gives that height up (collapses to its empty content, never `display: none`, since Ezoic fills only a visible place) once Ezoic leaves the place empty: Ezoic's documented `ezSlotComplete` event (`detail.placeholderId`, `detail.filled`) with `filled` not `true`, or no event within 10 seconds (`EMPTY_SLOT_TIMEOUT_MS`) while the placeholder holds no ad, since Ezoic sends none where it never tries a place, such as before the site is approved. A later `filled: true` restores the height.

### D6: `/ads.txt` redirect option in `@wolsok/spa-cdk-stack`

- New `SpaProps.redirects?: Record<string, string>`: exact request paths (`/ads.txt`) answered by the viewer-request function with a 301 to an absolute `https://` URL, query string dropped. It shares the function with `redirectTrailingSlash` and `resolveFolderIndex` and runs first. Synth fails for a key that is not an absolute path or a target that is not `https://`.
- Without `redirects` (every other app, and the portfolio in step 1) the generated function source and the synthesised stack are exactly as before; a spec checks it against the current source.
- `portfolio-cdk` names the target in a constant `ADS_TXT_MANAGER_URL = 'https://srv.adstxtmanager.com/19390/wolsok.de'` and passes `redirects` only when `ADS_TXT_REDIRECT_ON` is `true`; step 1 ships it `false`. Step 2 sets it `true` and removes `public/ads.txt` and its `noCacheFiles` entry.
- Why a redirect, not a fetched copy: Ezoic's manager keeps the partner lines current, a copy goes stale between deploys and ties the build to an outside service. The IAB ads.txt spec allows one redirect to another domain.
- Prerendering is unaffected: `ads.txt` is an asset in `public/`, not a route. The function runs before the cache and before S3, so the redirect wins over the object once on.

### D7: Privacy policy

- Section 3 "Werbung mit Google AdSense" becomes "Werbung mit Ezoic" with this German text (approved as draft in request 2673; final approval with this spec):

  > Die Seite zeigt Werbung über Ezoic, einen Dienst der Ezoic Inc., 6023 Innovation Way, Carlsbad, California 92009, USA. Dafür lädt dein Browser Skripte von Ezoic, die Cookies und ähnliche Techniken nutzen können, um Anzeigen auszuliefern, ihre Wirkung zu messen und Missbrauch zu verhindern. Über Ezoic können auch Werbepartner wie Google AdSense Anzeigen ausliefern; welche Partner das sind, zeigt das Einwilligungsfenster.
  >
  > Bevor Werbung lädt, fragt dich das Einwilligungsfenster von Ezoic (Gatekeeper, eine nach dem IAB Transparency & Consent Framework registrierte Einwilligungsplattform), ob Ezoic und seine Partner Daten für personalisierte Werbung verarbeiten dürfen (Art. 6 Abs. 1 lit. a DSGVO, § 25 Abs. 1 TDDDG). Deine Wahl speichert das Fenster in deinem Browser. Ohne Einwilligung zeigt Ezoic höchstens nicht personalisierte Anzeigen. Du kannst deine Wahl jederzeit über den Link „Datenschutz-Einstellungen" unten auf jeder Seite ändern oder widerrufen.
  >
  > Ezoic verarbeitet Daten auch in den USA; Ezoic Inc. ist unter dem EU-US Data Privacy Framework zertifiziert (Art. 45 DSGVO). Mehr dazu: Datenschutzerklärung von Ezoic und Werbepartner von Ezoic.

  (the last two names link to `https://www.ezoic.com/privacy-policy/` and `https://www.ezoic.com/privacy-policy/advertising-partners/`). Section 5 refers to "Anschrift wie in Abschnitt 3" for Google; that reference gets Google's address inline, since section 3 no longer names Google Ireland.

- The English part gets a section "Ezoic Services" with Ezoic's required wording verbatim from `https://g.ezoic.net/privacy/wolsok.de` (fetched 2026-12-14), with its links; the English summary names Ezoic instead of AdSense and the "Privacy settings" link. The German version stays the binding one.
- "Stand" moves to the date of the change; the `/privacy` route description names Ezoic instead of Google AdSense.

### D8: Performance

Gatekeeper's two scripts block the parser at the top of every page, as Ezoic requires; `sa.min.js` is `async`. They are external, so the Angular budgets do not see them. Lighthouse (report-only) will show it; no new gate. The step-1 PR names the Lighthouse LCP and TBT of `/` before and after from the CI log.

### D9: Docs

`CLAUDE.md`'s portfolio paragraph (SEO & Sitemaps) and the privacy route description replace AdSense with Ezoic and point to this spec; it names the redirect switch for step 2.

## Owner steps (manual)

1. Ezoic: add `wolsok.de` at https://pubdash.ezoic.com/join (Incubator if under 250k visitors), integration "JavaScript".
2. Settings > Privacy > Consent Management: enable GDPR (request 2672).
3. Settings > Privacy > Privacy Policy: `https://wolsok.de/privacy`.
4. EzoicAds > Ad Transparency > Ads.txt: JavaScript, import the existing lines, make sure the `google.com` line is there, Verify once step 2 is live.
5. EzoicAds > Ad Positions > Placeholders: the ids of D5.
6. Optional: link AdSense and add it under Mediation.
7. EzoicAds > Ad Transparency > Google MCM: send and accept the invite.

## Acceptance

1. Every prerendered indexable page's HTML has Gatekeeper's two scripts as the first scripts of its head, then `sa.min.js` (`async`) and the `ezstandalone` stub; none of them is injected at runtime.
2. No page loads `adsbygoogle.js`; the `google-adsense-account` meta tag stays.
3. The not-found page's HTML (`404/index.html`) holds no `script[data-ads]`.
4. The home page and every blog article render exactly one `ezoic-pub-ad-placeholder-<id>` div with the ids of D5; career, blog list, privacy, impressum and not-found render none.
5. In the browser, a placeholder pushes `showAds(<id>)` once when shown and `destroyPlaceholders(<id>)` when its page is left; during prerendering nothing is pushed.
6. The footer's "Privacy settings" / "Datenschutz-Einstellungen" link calls `ezCMP.generateCMPFromPrivacyCenter()` and stays on the page where it works, and otherwise leads to `/privacy#ads`; a click with a modifier key or another button stays the browser's (new tab).
   6a. A place reserves its height, collapses on `ezSlotComplete` without fill or after 10 seconds without an event and without an ad inside, and regains it on a later fill.
7. `/privacy` names Ezoic with the approved German section 3 and Ezoic's English wording, no longer AdSense as the ad network.
8. `@wolsok/spa-cdk-stack`: with `redirects` the function answers each exact path with a 301 to its target and leaves other paths to the existing rules; without it the function source and the synthesised template equal today's; invalid keys or targets fail synth.
9. `portfolio-cdk` synthesises without a redirect in step 1, and with the `/ads.txt` 301 when `ADS_TXT_REDIRECT_ON` is `true`.
10. `public/ads.txt` and `public/app-ads.txt` keep the Google line (step 1).
11. `nx affected -t lint,lint-templates,test,build` is green; the portfolio's budgets hold.
12. Live after deploy (step 1): `https://wolsok.de/` serves the Gatekeeper and Ezoic scripts and no `adsbygoogle.js`; checked with `curl`.

## Open questions

None. The placeholder ids may change once the owner reads them in the Ezoic dashboard (D5).
