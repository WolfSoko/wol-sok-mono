# shared-analytics

Usage statistics with Firebase Analytics (GA4), only with the visitor's
consent (Google Consent Mode, basic: nothing loads before it).

- `provideFirebaseAnalytics({ consent, app })` in the browser's app config
  turns it on: page views from the router (the route's pattern, never the URL,
  query or hash) and the events the app tracks.
- `Analytics` (`track`, `screenView`, `setUserProperties`) is what the app
  calls; inject it optionally, so builds and hosts without analytics stay
  free of it.
- `ConsentPrompt` (`asking`, `choice`, `ask`, `decide`) is what the app's
  consent banner and settings use. The analytics follow the `consent` option,
  a `ConsentFactory`: `storedConsent(key)` where the app asks itself (the
  choice kept in `localStorage`; the bacteria game), `tcfConsent({ vendor,
  purposes })` where the site's consent management platform asks (read
  through the IAB TCF API; denied where the GDPR does not apply; RollaPolla
  with Ezoic's Gatekeeper). On a withdrawal the analytics stop and delete
  their cookies. Events from before the choice wait in memory and are sent
  only once the visitor consents.

What each app measures, and what to set up in GA4 for it, is in
[`docs/analytics.md`](../../../docs/analytics.md).

Run `nx test shared-analytics` for the unit tests.
