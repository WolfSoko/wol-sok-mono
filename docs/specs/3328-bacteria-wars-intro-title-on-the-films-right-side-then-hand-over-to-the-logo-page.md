# Spec: Bacteria Wars intro: title on the film's right side, then hand over to the logo page ([#3328](https://github.com/WolfSoko/wol-sok-mono/issues/3328))

## Goal

The intro film that opens the game on its own site shows the game's name,
"Bacteria Wars", on the right side of the picture, and when the film is
over the game shows the loading screen (the logo page: round logo and
title) once more before the main menu, instead of cutting straight from
the film to the menu.

## Today

- Order on the game's own site: loading screen (`#bacteria-game-splash` in
  `apps/bacteria-game-remote/src/index.html`) → intro film → main menu.
- `IntroFilm.opening()` (`films/intro-film.ts`) plays `FILMS.intro`
  (`title-dish.mp4`, 1280×720, 24 fps, 5 s) and resolves once the player
  is rendered over the menu; the stage (`bacteria-game.component.ts`) then
  calls `dismissSplash` (`splash.ts`), which fades the loading screen out
  over the film's poster and removes it. The film ends into the menu.
- The film holds no text. From about 3 s on the dish sits in the left
  third of the frame and the right half is dark, calm space; frames 97 to
  120 (4.0 s to 5.0 s) hold still.
- `index.html` removes the loading screen after 20 s whatever happens, so a
  broken start does not hide behind it.

## Non-goals

- Re-rendering `title_dish` or changing the web copy or the YouTube reel:
  the title is drawn by the game, the film files stay as they are.
- Any change inside the showcase shell: the intro does not play there and
  the shell has no loading screen of the game's.
- Changing when the intro plays (own site, once per visit, setting
  `introFilm`, not with `prefers-reduced-motion`) or the other films.
- A new look for the loading screen.

## Decisions

1. **The title is drawn over the film by the player, not baked into the
   video.** A film in the catalog may name the moment its title shows:
   `Film.titleFromMs` (`null` for none); the intro's is `3000`, when the
   dish has settled in the left third and the right side is dark. Reason:
   no re-render of the cinematic, the reel stays untouched, and the text
   uses the game's own face and colours.
2. **What it looks like:** "Bacteria Wars" as the main menu and the
   loading screen write it (Bricolage Grotesque 800, "Wars" in the player
   colour `#ff7a2e`), in the right half of the film's frame, centred there
   and vertically. It is placed and sized against the 16:9 frame the
   picture fills (`object-fit: contain`), not against the stage, so on a
   phone held upright it stays on the picture, not on the bars. It is
   `aria-hidden`: the film's dialog already carries its name.
3. **When it shows:** from the moment the picture's own clock
   (`currentTime`, read on `timeupdate`) reaches `titleFromMs`, fading in
   over 600 ms; with `prefers-reduced-motion` it appears without the fade.
   It stays to the film's end. Reading the picture's clock, not a timer,
   keeps it in step with a film that started late or stalled. It shows
   wherever the intro plays, also when the player plays it from "How to
   play".
4. **The logo page after the film is the loading screen's own element.**
   While the film plays, `#bacteria-game-splash` is faded out but kept in
   the page; when the film ends it fades back in as the logo page: the
   class `logo-page` hides the loading bar and "Growing the colonies…"
   (`visibility: hidden`, so logo and title stay where they stood), since
   nothing loads any more. Reason: one look, one element, no second copy
   of the loading screen in Angular.
5. **How the logo page leaves:** it holds for 1.5 s
   (`LOGO_PAGE_HOLD_MS`), then fades out (400 ms, as today) into the menu
   and is removed. A tap, or Escape, Enter or Space, takes it away at once,
   like the film's skip (the same keys, `films/skip-keys.ts`); for its first
   400 ms (`FILM_SKIP_GUARD_MS`) taps and keys do nothing, so the second tap
   of the double tap that skipped the film does not skip the logo page too.
   While it shows, no key pressed alone reaches the game (shortcuts with
   Control, Meta or Alt do): the menu behind it must not be pressed unseen.
   Removed or hidden by something else meanwhile (the 20 s fallback, the
   legal pages, the game opening anew), it lets go of the keys at once; the
   fallback in `index.html` leaves a loading screen the game has taken over
   (`done` or `logo-page`) alone.
6. **Which endings lead to it:** `watched`, `skipped` and `failed` show the
   logo page; `closed` (the game took the film away itself: a match that
   started, the stage going) goes straight on, since what took the screen
   must not be covered. For the same reason a match that starts by itself
   while the logo page shows (the host's online start), and the Escape the
   browser takes to leave its fullscreen, end the logo page at once
   (`IntroFilm.giveWay`), as they end a film. Without a film (showcase, setting off, reduced
   motion, settings unknown, no player) the loading screen goes straight to
   the menu as today: the visitor has just seen it.
7. **Where the logic lives:** `splash.ts` gains `hideSplash` (fade out,
   keep) and `showLogoPage` (fade back in as the logo page, hold, leave,
   resolve); the class names are constants there, beside `SPLASH_ID`.
   `IntroFilm.opening()` takes over the whole handover (hide the loading
   screen once the film covers the menu, the logo page after it) and
   resolves once the menu shows; the stage only calls it. Where the
   element is gone (an app without it, a page that removed it), nothing
   shows and the menu follows at once.
8. **Over a stage in native fullscreen:** on a touch device the stage may
   be in the browser's fullscreen (the top layer), where nothing outside it
   is seen. The logo page then moves into that element before it fades in
   (found while testing on a portrait touch viewport).

## Acceptance

1. On the game's own site, with the intro due, the film shows "Bacteria
   Wars" in the right half of its picture from 3 s on, fading in; before
   that no title shows.
2. The title stays on the picture, not on the bars, on a stage of another
   shape than 16:9 (portrait phone).
3. Other films show no title.
4. When the intro is watched to its end, skipped (tap, Skip, Escape, Enter,
   Space) or fails, the logo page (round logo and "Bacteria Wars", without
   loading bar and note) shows, then the main menu after about 1.5 s.
5. A tap or Escape, Enter or Space on the logo page takes it away at once,
   but not within its first 400 ms; those keys do not reach the menu while
   it shows.
6. A film closed by the game (a match starting) leads straight to what
   took the screen, without the logo page.
7. Without the intro (setting off, reduced motion, inside the showcase)
   the loading screen goes straight to the menu, as before.
8. Unit specs cover the above; the e2e films spec checks the handover in a
   browser; lint, format, typecheck and the affected tests are green.

## Open questions

None blocking. The hold of 1.5 s and the title's start at 3 s are first
values to judge on the device; both are one constant each.
