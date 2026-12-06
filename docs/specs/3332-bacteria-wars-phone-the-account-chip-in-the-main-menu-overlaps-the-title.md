# Bacteria Wars, phone: the account chip in the main menu overlaps the title (#3332)

## Goal

On a portrait phone (390x844 and the like) the main menu's header buttons
(account chip, sound, fullscreen) and the h1 title "Bacteria Wars" never
overlap, for a guest and for a signed-in player.

## Cause

`main-menu.component.scss` positions `header.top` absolutely in the menu's
top right corner, over the first row of the layout, where the hero's title
starts. On a wide screen the title (the hero is at most 30rem wide) ends far
left of it. On a portrait phone the title's size follows the width
(`clamp(2.5rem, min(9vw, 15vh), 6rem)`), so it spans the whole row: measured
on the emulator build, the header's box (two buttons, 104px, without the
chip) intersects the title's at every width from 320 to 600px; the chip adds
a third button (48px) and pushes the sound button over "Wars". From 768px
the title wraps inside the hero and the header sits clear of it.

## Decisions

- **On a narrow portrait menu the header takes a row of its own, above
  the title**, right-aligned as before (`position: static`,
  `align-self: flex-end` in the screen's flex column). The title keeps its
  size and its one line; nothing has to guess how wide the chip or the
  title is, so neither a longer German label nor a later chip (#3175 plans
  a more prominent sign-in) brings the overlap back.
  Rejected: right padding on the title (it would wrap "Bacteria / Wars" on
  every phone), a smaller title (the hero's look changes), moving the chip
  in the template (the reading and tab order would change for every
  layout).
- **Breakpoint `width <= 48rem`**: above 40rem the chip shows its label
  ("Sign in"), so the corner header is at its widest there; measured as a
  guest, its box still meets the title's at 700px and clears it from about
  740px (the review of PR #3401 found it; a first draft stopped at 40rem).
  48rem (768px) clears that with margin, and the title wraps inside the
  hero from there. Only where the height is above 30rem: the landscape
  phone layout (`max-height: 30rem`) keeps its own rail of stacked buttons
  beside the card.
- **Wider viewports unchanged**: the header stays absolute in the corner.
- The chip's comment "On a phone the icon alone, beside the title" becomes
  "above the title".

## Non-goals

- The chip's own look (#3175 redesigns the sign-in).
- The landscape phone layout and the wide layout.

## Acceptance

1. At 390x844 the boxes of the header (with the chip) and of the h1 title
   do not intersect, as a guest and signed in.
2. At 320x640, 600x960 and 700x1000 (guest, chip with its label) the same
   holds.
3. At 1280x800 and 1920x1080 the header sits in the top right corner over
   the layout as before (same position as on main).
4. At 844x390 (landscape phone) the stacked rail is unchanged.
5. An e2e spec in `apps/bacteria-game-remote/e2e/` checks 1 and 2 (guest)
   and 3 (header still in the title's row on a wide screen).

## Open questions

None.
