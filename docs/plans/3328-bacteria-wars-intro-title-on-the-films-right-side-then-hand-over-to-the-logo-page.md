# Plan: Bacteria Wars intro: title on the film's right side, then hand over to the logo page ([#3328](https://github.com/WolfSoko/wol-sok-mono/issues/3328))

Spec: `docs/specs/3328-bacteria-wars-intro-title-on-the-films-right-side-then-hand-over-to-the-logo-page.md`.

All paths below `libs/features/lazy/bacteria-game/src/lib/` unless they
start with `apps/`.

## 1. The catalog names when a film's title shows, test first

- `films/film-catalog.spec.ts`: only the intro has a `titleFromMs`, `3000`.
- `films/film-catalog.ts`: `Film.titleFromMs: number | null`, set on every
  film; `films/film-screen.ts`: `FilmShowing.titleFromMs` filled in
  `play()`; `films/film-screen.spec.ts` fixture gets the field.
- `npx nx test feat-lazy-bacteria-game --testPathPattern=films`.
- Commit `feat(feat-lazy-bacteria-game): films name when their title shows`.

## 2. The player draws the title, test first

- `films/film-player.component.spec.ts`: a titled film shows no
  `.film-title` before its picture's `currentTime` reaches `titleFromMs`
  (a `timeupdate` dispatched with `currentTime` set), shows it after; a
  film with `null` never shows it; the title is `aria-hidden` and reads
  "Bacteria Wars".
- `films/film-player.component.ts`: a signal `titleShown`, set on
  `timeupdate` from `currentTime`, reset when the film changes.
- `films/film-player.component.html`: a frame box in the picture's grid
  area holding the title, `@if (film.titleFromMs !== null)`, class `shown`
  once due.
- `films/film-player.component.scss`: `.film` is a size container; the
  frame is `min(100cqw, 100cqh * 16 / 9)` wide at 16:9, centred; the title
  sits in its right half, sized by the frame, fading in over 600 ms, no
  fade with reduced motion. Check the component style budget.
- Commit `feat(feat-lazy-bacteria-game): show the game's name on the intro film`.

## 3. The loading screen returns as the logo page, test first

- `splash.spec.ts`: `hideSplash` adds `done` and keeps the element;
  `showLogoPage` removes `done`, adds `logo-page`, resolves and removes the
  element after `LOGO_PAGE_HOLD_MS` plus the fade; a tap or Escape, Enter,
  Space after `FILM_SKIP_GUARD_MS` ends it at once and is not passed on
  (`defaultPrevented`, a document listener sees nothing); within the guard
  nothing happens; other keys pass; without the element it resolves at once.
- `splash.ts`: the class constants, `hideSplash`, `showLogoPage` (capture
  listeners on the document for `keydown`, on the splash for
  `pointerdown`, removed when it leaves).
- `apps/bacteria-game-remote/src/index.html`: the `logo-page` rules
  (bar and note `visibility: hidden`) and the comment on the handover.
- Commit `feat(feat-lazy-bacteria-game): the loading screen can return as the logo page`.

## 4. The intro hands over to the logo page, test first

- `films/intro-film.spec.ts`: rewritten against the splash element and
  `opening()`'s resolution: the loading screen stays until the film is
  rendered, then fades (`done`) but stays; after `watched`, `skipped`,
  `failed` the logo page shows and `opening()` resolves after it; after
  `closed` the screen goes at once; without a film it goes at once (the
  existing no-film cases).
- `films/intro-film.ts`: `opening()` does the handover, resolves once the
  menu shows.
- `bacteria-game.component.ts`: `void introFilm.opening()` without
  `dismissSplash`; its spec's "keeps it through the game's opening" case
  rewritten to the new contract (the stage leaves the splash to the intro).
- `libs/features/lazy/bacteria-game/CLAUDE.md`: the Films section on the
  title and the handover.
- Commit `feat(feat-lazy-bacteria-game): the intro hands over to the logo page`.

## 5. E2E

- `apps/bacteria-game-remote/e2e/pos/bacteria-game.po.ts`: a `logoPage`
  locator (`#bacteria-game-splash.logo-page:not(.done)`).
- `apps/bacteria-game-remote/e2e/films.spec.ts`: after a skipped intro the
  logo page shows and then gives way to the menu; the existing intro tests
  wait for the logo page to go before using the menu.
- Run `npx nx run bacteria-game-remote:e2e` for `films.spec.ts` on
  Chromium.
- Commit `test(bacteria-game-remote): the intro hands over to the logo page`.

## 6. Checks and PR

- `npx nx format:write`, `npx nx affected -t lint,lint-templates,test,typecheck-specs`,
  `npx nx build bacteria-game-remote` (budgets).
- Screenshots of the title on the film and of the logo page (landscape and
  portrait) for the PR.
