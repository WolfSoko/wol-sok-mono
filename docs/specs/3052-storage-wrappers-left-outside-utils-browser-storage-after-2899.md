# #3052 Storage wrappers left outside utils-browser-storage

Issue: [#3052](https://github.com/WolfSoko/wol-sok-mono/issues/3052).

## Goal

The last production module that reaches a Web Storage by itself goes through
`@wolsok/utils-browser-storage`, and the project rule covers
`sessionStorage` too.

## What is left of the issue

Checked on `main` at 74.234.5 (`git grep` for `sessionStorage` and
`localStorage` outside specs and e2e):

| Part of the issue                           | State                                                                                                       |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `twa-session.ts` with its own `try`/`catch` | Open: this change.                                                                                          |
| `reload-on-stale-bundle.ts` unguarded       | Done by #3405: it is `@wolsok/utils-stale-bundle` and takes `tabStorage()`, `readStored` and `writeStored`. |
| A session variant of `deviceStorage`        | Done by #3405: `tabStorage()`.                                                                              |
| `'1'`-flag helpers into the lib             | Obsolete: `flagGesetzt`/`flagSetzen` went with Korbjäger (#3132). `twa-session.ts` is the only flag left.   |
| 2. `LokaleLetzteAntworten`, `onFull` hook   | Obsolete: removed with Korbjäger (#3132).                                                                   |
| 3. Caps in `auswahlDokumentLesen`           | Obsolete: removed with Korbjäger (#3132).                                                                   |

## The defect

`isTwaSession` (`libs/features/lazy/bacteria-game/src/lib/support/`) reads
`document.defaultView?.sessionStorage` outside its `try`. Where the browser
withholds site data that access itself throws a `SecurityError`, before the
launch URL and the referrer are looked at. The callers run it in
`afterNextRender` (tips, install offer) and for the analytics' user
properties, so there neither the tips nor the banner's state gets settled.

## Decisions

- **`isTwaSession(document, appPackage, storage = tabStorage())`** with
  `readStored`/`writeStored`. The default keeps the three callers as they
  are; the parameter lets the spec pass a fake, as the lib's helpers do.
  `document` stays for the URL and the referrer.
- **No flag helper in the lib.** One caller needs one; `'1'` becomes a named
  constant in the file.
- **Key and value stay** (`bacteria-game.twa`, `1`): no migration, open
  tabs keep their flag.
- **CLAUDE.md rule 11 names `sessionStorage` and `tabStorage()`**, since
  that gap is how these wrappers were left over.

## Non-goals

- No lint rule against direct storage access.
- No change to when the game counts as running in the app.

## Acceptance

1. `isTwaSession` has a spec of its own: launch URL, referrer (with and
   without the trailing slash), another app's referrer, the flag kept for a
   reload, and a storage that is missing or throws.
2. With a window whose `sessionStorage` access throws, it answers from the
   URL and the referrer and throws nothing.
3. No production source outside `libs/utils/browser-storage` accesses
   `sessionStorage` or `localStorage` itself, except test helpers and the
   inline script in `apps/portfolio/src/index.html`, which restores the
   theme before the first paint and can import nothing.
4. The game lib's tests, spec typecheck and lint are green.

## Open questions

None.
