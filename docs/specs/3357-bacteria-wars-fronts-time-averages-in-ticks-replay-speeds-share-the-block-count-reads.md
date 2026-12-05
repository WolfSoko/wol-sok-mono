# 3357 — Bacteria Wars fronts: time averages in ticks, share the block-count reads

Issue: [#3357](https://github.com/WolfSoko/wol-sok-mono/issues/3357), follow-up of [#3349](https://github.com/WolfSoko/wol-sok-mono/issues/3349).

## Goal

1. The fronts (`FrontTracker`, `libs/features/bacteria-rendering/src/lib/arena/fronts.ts`) judge who gains ground on match time, not wall-clock time, so a replay at 1x, 2x and 4x shows the same fronts at the same match moment.
2. The CPU simulation counts its bacteria into blocks at most once per read cadence (100 ms), shared by the minimap and the fronts, instead of once for each of them.
3. The mark pipeline the fronts and the weapons both draw through no longer carries weapon names.

## Non-goals

- No change to the simulation itself, the balance, replays or determinism: the engine only reports the tick its counts belong to.
- No change to how the fronts look or to their tuning constants (the averages keep their 0.25 s and 1.2 s, now of match time).
- The bots' block reads (`bot-senses.ts`) stay as they are: they must read the current tick's counts, or replays would play differently.
- The display easing of a front (rise, fade, flip, turn) stays on wall-clock time: it is a visual transition, and a paused replay should still settle.

## Decisions

- **`BlockCounts` carries `tick`**, the simulation step its counts were taken after (`simulation.ts`). `BacteriaSimulation` keeps a step counter (reset by `init`, raised by every step that runs); `GridWar` stamps its report's `reportStep`, so the GPU's lagged counts are timed by the tick they show, not the tick they arrive at. Reason: the only clock both simulations and a replay share is the tick.
- **`FrontTracker` times its averages by the tick gap between two reads** (`gap × TICK_SEC`), and takes counts of the same tick as no news (replacing the identity check of `counts`, which `GridWar` hands out as a new object each call anyway).
- **A tick gap of a second or more, or a tick going backwards, starts the fronts over** (`JUMP_TICKS = TICKS_PER_SEC`). This replaces the `warJumped` frame flag, which is removed from `FrontFrame`, `ArenaFrame`/`ArenaContent`, `arenaContent` and `ReplayScene`. Normal play reads at most 4 × 6 = 24 ticks apart (4x replay, 100 ms cadence), so a second leaves room for a frame hitch; a seek back and a restart go back, the skip buttons jump further ahead, and a seek less than a second ahead reads as the play it skipped, which is what happened in the war. While a seek plays on, each read is such a jump, so no front builds up, as with `warJumped`. The cap on a gap (`MAX_GAP_SEC`) goes: a gap below the jump is played match time.
- **One paced reader shares the reads**: `PacedBlockSource` (`arena/paced-block-source.ts`, rendering lib) wraps a `BlockSource` and reads it again only once 100 ms have passed since its last read that brought counts (a clock is injectable for specs). `FrontFx` drops its own cadence (`READ_SEC`) and reads its source every frame; `arenaContent` takes the paced source from its caller (typed `PacedBlockSource`, so no caller hands the fronts an unpaced simulation). `StageFrame` keeps one per simulation and reads the minimap from the same one (dropping `MINIMAP_UPDATE_MS` and `minimapUpdatedAt`; the minimap repaints its counts only when the paced reader brought new ones). `ReplayScene` keeps one per run. Reason: the cadence lives in one place, where both readers meet, and the engine stays untouched.
- **Part 3 is kept**: `MarkKind`, `WeaponMark`, `MarkLayer` and the shared colour helper move from `weapon-fx.ts` to `arena/marks.ts` as `MarkKind`, `Mark`, `MarkLayer`; `drawWeaponMarks` becomes `drawMarks`, `drawWeaponLayer` `drawMarkLayer`, `pushWeaponMarks` `pushMarks`. A mechanical rename in its own commit, no behaviour change. Reason: the fronts are the second user of the pipeline, and `weapon-fx.ts` (1 370 lines) sheds a part that is not about weapons.

## Acceptance

- A spec drives one scripted war through `FrontTracker` read at the 1x, 2x and 4x cadences (every 6, 12 and 24 ticks, with the wall time of each speed) and finds the same fronts (block, winner, intensity within 0.05) at the same tick. It fails on the wall-clock timing.
- A spec shows a jump (a tick gap of a second, or a tick going back) clears every front, and that counts of an unchanged tick change nothing.
- A spec of `PacedBlockSource` shows two readers in one cadence cause one read of the source, and a read again once the cadence passed; a `StageFrame` spec shows the minimap and the fronts share it.
- `BacteriaSimulation` and `GridWar` specs show the tick their counts carry.
- Determinism and replays unchanged: the golden replay specs and the engine's tests pass unchanged; the mark rename changes no spec's expectations.

## Open questions

None.
