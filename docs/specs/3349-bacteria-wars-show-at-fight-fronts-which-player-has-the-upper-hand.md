# Bacteria Wars: show at the fight fronts which player has the upper hand (#3349)

Issue: [#3349](https://github.com/WolfSoko/wol-sok-mono/issues/3349) ("Kampfzonen visuell zeigen, welcher Spieler die
Oberhand hat"). The file name is the title in English, as the repo's rule 10 asks.

## Goal

Where colonies fight, the arena shows at a glance which colony is winning there: the winning colony's colour along the
front, and chevrons that point the way it pushes into the losing one. When the fight turns, the effect turns with it.
It reads without telling colours apart, costs little on a phone, and shows in replays as in the match.

## What the arena shows today

- The WebGL painter flashes each fight in orange and white (`EFFECTS_FRAGMENT` in `arena/gl/shaders.ts`, from the GPU
  simulation's effect texture): it shows **that** cells change hands, not **who** takes them. The glow is skipped with
  reduced motion, and the Canvas 2D painter (software renderers) and the CPU simulation have no fight glow at all.
- Weak bacteria fade and supercharged ones burn white (`slime-painter.ts`): a hint at strength, not at who wins.

## Decisions

1. **Who wins is who gains ground, read from the block counts.** `Simulation.blockCounts()` already gives, for every
   simulation (the CPU one, the integer GPU passes, `intSimulation` in replays), each colony's bacteria per block of
   `influenceCellSize` cells (8 on the base grid). A block is a **front** where two colonies or more have at least
   `MIN_PRESENT` (4) bacteria in it and the 8 blocks around it, and both have bacteria in the block itself. Each
   colony's share of the block's bacteria is averaged quickly (0.25 s) and slowly (1.2 s); the quick average above the
   slow one means its share rises. The colony whose share rises most against the one whose share falls most has the
   upper hand; their **lead** (the difference) sets the strength, from nothing below 0.025 to full at 0.16
   (`smoothstep`). Reasons:
   - It is what the player means by "winning here": the front moves into the other colony. Captures alone (the GPU's
     effect texture) do not say it: both sides capture at a front that stands still.
   - It needs nothing new from the engine or the GPU: no shader of the simulation, no readback, no change to the
     engine, its determinism, replays or `BALANCE_VERSION`. The GPU report is read back each frame already, for the
     colony summaries; the CPU simulation counts its blocks once per tick when asked (one pass over its cells, far
     less than drawing them).
   - The same numbers drive every painter and simulation, so the effect looks alike everywhere and in replays.
2. **A front that stands still shows nothing.** Nobody has the upper hand there; the existing fight glow still shows
   the fighting. Chevrons everywhere two colonies touch would bury the arena and say nothing.
3. **The look: a glow in the winner's colour along the front, and chevrons on it.** Per front block a soft glow of the
   winner's colour (1.1 blocks round, up to 55 % opaque); on a spaced subset of those blocks (at least 1.8 blocks
   apart, strongest first) a chevron of two arms meeting at a tip, in the winner's colour lightening towards white at
   the tip, rimmed dark. It points from the winner's bacteria around the block towards the loser's. Its size and
   opacity grow with the strength. Reasons:
   - The glow tints the losing colony's edge in the colour of the one overrunning it: the front reads at a glance,
     even zoomed out.
   - **Colour-blind players:** the chevrons' direction says who advances without any colour: the side they point
     away from is winning there. The dark rim keeps them visible on either colony, whatever its colour.
   - Chevrons are the common sign for "advancing" in games and maps; they need no legend.
4. **A fight that turns fades first.** When the winner of a block changes, its glow and chevron fade out (0.1 s) and
   come back in the new winner's colour and pointing the new way. A front shows within about 0.15 s and fades in
   0.45 s once its lead is gone, so a flickering lead does not flicker on screen.
5. **Drawn as marks, like the weapons' effects.** `FrontFx` fills a `MarkLayer` of `glow` and `ellipse` marks (the
   chevron's arms and rim are ellipses), which both painters already draw: the WebGL painter in one instanced call of
   its shape batch, the Canvas 2D painter as paths and gradients. No new shader, no new mark kind. It is drawn over the
   colonies and the fight glow, under the weapons, the jam and the crosshairs.
6. **Cheap on phones.** New counts are judged once per tick or report (blocks × colonies × 9 additions, about
   40 × 23 blocks on the base grid); each frame only eases what shows and lays the marks. The fronts drawn are capped
   by the particle budget of the screen resolution (`particleBudget / 5`, at most 48), only fronts in the camera's view
   count, and the chevrons are spaced. Reduced motion keeps the effect (it is information) but without the chevrons'
   sway.
7. **Data path.** `ArenaFrame` gets an optional `blockCounts` (absent in the previews, null before the first report),
   filled by `arenaContent` from `simulation.blockCounts()`, which both the stage and the replay viewer use. The block
   counts are per colony in the order of `colonyLayers()`, which gives each front's colour.
8. **Script budget (#3331).** Two small modules in `feat-bacteria-rendering` (no new dependency); the growth is
   measured on the production build and named in the PR. No budget is raised in this PR: if it pushes `allScript`
   over its error, the code is cut, and the warning itself stays #3331's.

## Non-goals

- No change to the simulation, its shaders, the engine or the rules of the fight.
- No HUD element (a tug-of-war bar per front); the effect lives at the front.
- The existing orange fight glow stays as it is.
- No setting to switch it off; a toggle can follow if players ask for one.

## Acceptance

1. In a running match, at a front where one colony gains ground, its colour glows along the front and chevrons point
   into the losing colony; when the other colony starts to gain there, the effect fades and comes back in its colour,
   pointing the other way. (Unit specs of `FrontTracker` and `FrontFx`; screenshots of a match on both painters in the
   PR.)
2. The effect reads without colour: the chevrons' direction and their dark rim (spec of the marks; screenshots).
3. No noticeable frame-rate drop on mobile, and the scripts grow only by the two modules: per-frame work bounded by the
   budget cap (spec), the perf e2e (`perf.spec.ts`) frame interval compared before and after on the same machine, the
   production build's `allScript` and chunk sizes compared before and after and named in the PR.
4. Replays show the effect alike: `arenaContent` hands the block counts to both the stage and `ReplayScene` (spec of
   `arenaContent`).

## Open questions

- None blocking. The look's numbers (sizes, thresholds) are tuned against matches against the computer on SwiftShader
  (Canvas 2D and WebGL2). The repo asks a change to the GL painters for a manual check on a real device; this session
  has none, so the PR says so, and the check falls to the owner (a phone on the preview or after the deploy).
