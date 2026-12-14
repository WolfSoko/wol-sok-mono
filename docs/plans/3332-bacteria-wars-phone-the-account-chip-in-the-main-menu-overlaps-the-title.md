# Plan: account chip overlaps the title on a phone (#3332)

Spec: `docs/specs/3332-bacteria-wars-phone-the-account-chip-in-the-main-menu-overlaps-the-title.md`

1. **Failing e2e spec.** `apps/bacteria-game-remote/e2e/main-menu-layout.spec.ts`:
   a guest's main menu, loaded once and resized through 320x640, 390x844,
   600x960 and 700x1000 (one `test.step` each, `expect.poll` on the boxes
   from the page object's `boxOf`): `header.top` and `h1.title` do not
   intersect; at 1280x800 the header sits beside the title in the right
   corner (the wide look unchanged). Run it against the emulators: red on
   main. Commit with step 2.
2. **Header in its own row on a narrow portrait menu.**
   `libs/features/lazy/bacteria-game/src/lib/menu/main/main-menu.component.scss`:
   `@media (width <= 48rem) and (height > 30rem) { .top { position: static;
   align-self: flex-end; } }` with a comment why; update the chip's comment
   in `guest/account-chip.component.ts`. e2e green; screenshots before and
   after at 320, 390 (guest and signed in), 600, 1280, 844x390.
   Commit `fix(feat-lazy-bacteria-game): keep the main menu's header clear of the title on a phone (#3332)`
   with the spec, plan and e2e spec.
3. Checks: `nx format:write`, `nx affected -t lint,lint-templates,test`,
   the e2e spec. PR "Closes #3332" with the screenshots.
