# 15. Bacteria Wars: a deterministic GPU simulation

- Status: proposed
- Date: 2026-10-24
- Scope: `libs/features/lazy/bacteria-game` (`gl/`, `state/`), the coming
  functions app (ADR 0011), CI (ADR 0014)

## Context

The game has two simulations with different rules:

- **The CPU simulation** (`state/simulation/bacteria-simulation.ts`) moves bacteria one
  after the other. It is deterministic: online lockstep (ADR 0009), replays,
  ranked matches and the server's verification (ADR 0011, 0012) all run on
  it.
- **The GPU simulation** (`gl/gpu-simulation.ts`, `gl/simulation-shaders.ts`)
  lets every free cell claim one of the bacteria that want to move into it,
  then applies the claims. It is far faster and runs local play on most
  devices, but it is not deterministic: its intents and energy updates use
  float maths that differ between GPUs.

Recording a local match therefore switches it to the CPU, which is slower
and whose medal limits for the generated levels are not checked. "Record
local matches" is off by default for that reason (PR #2596).

A spike (2026-10-24) tested whether the GPU simulation can be made
deterministic:

- **Integer-only movement matched bit for bit.** An integer-only version of
  the movement passes (influence, hunt, claim, apply) on a 320×180 online
  grid with walls, ice, heat and 4 colonies gave identical state hashes on
  every frame:
  - ANGLE on SwiftShader (Vulkan);
  - ANGLE on Mesa llvmpipe;
  - Firefox's WebGL on llvmpipe;
  - a bit-exact TypeScript reference in Node.

  It held for 1,200 claim/apply steps with 6k bacteria and 600 steps with
  36k bacteria.

- **The float version does not match.** The production float maths of the
  same passes differed between SwiftShader and llvmpipe:
  - `atan` gave different bits on 97% of texels;
  - the octant pick differed on 2 texels per million;
  - the combat energy update differed on 29 per million.

  At game scale that desyncs within a few dozen ticks.

- **The shaders are not the only source of drift.** The CPU side of the GPU
  simulation follows readback timing:
  - the division budget (`stepsBehind`);
  - pellet draining;
  - colony summaries;
  - the active area.

  The seed is only the step count, with no match seed.

- **A CPU port is slow.** The TypeScript reference costs about 5 ms per
  movement step at 6k bacteria (3 steps per tick), against about 4 ms for
  the CPU simulation's whole tick. A full port would verify a 3-minute match
  in roughly 3–8 minutes untuned. That is fine for the server, borderline
  for replays, and unusable for live play.

## Decision

The GPU simulation becomes a deterministic ruleset of its own:

1. **Integer-only shaders.** All state stays integer:
   - energy is Q14 throughout;
   - random draws are compared as 32-bit uints against thresholds computed
     on the CPU;
   - directions are fixed-point vectors with an exact integer square root,
     and the octant is picked by integer cross products. This replaces
     `atan`, and its average step points exactly along the direction;
   - every uniform that feeds the state is a fixed-point integer with a
     written-down bound below 2^31, since GLSL ES 3.00 has no 64-bit
     multiply;
   - every state-relevant intermediate (Q14 products, cross products,
     energy sums) has a written-down bound below 2^31 too, so no value ever
     wraps. Products round by an arithmetic right shift (towards minus
     infinity) on both sides: `>>` on `int` in GLSL, `>>` on an
     `Math.imul` result in TypeScript, so the two agree bit for bit;
   - no signed division or modulo.

   The bounds are part of the code: each Q-format helper names its range,
   and the TypeScript reference asserts it in tests. The CI cross-check
   (decision 4) includes scenarios that drive energy, counts and vectors to
   these bounds.

   Painting stays float; it never feeds back into the state.

2. **A deterministic data flow between CPU and GPU.** Nothing the state
   depends on may follow readback timing. This covers the division budget,
   pellet eating, colony counts and the active area. Each is computed on the
   GPU from that tick's state, or read back at a fixed lag of k ticks. The
   active area is either proven to cover everything that can change, or
   deterministic mode runs the full grid.

   Random draws follow one contract on the GPU, in the TypeScript reference
   and on the server. Each draw hashes the cell and a salted frame seed:
   `pcg3d(x, y, frameSeed ^ salt * 0x9E3779B1)`. That is the PCG-based 3D
   hash the spike used (Jarzynski and Olano), in 32-bit unsigned arithmetic,
   returning `x ^ y ^ z`. `frameSeed` mixes the match seed (`MatchPlan.seed`,
   carried in the replay header and the online handshake) with the step
   number. Each pass names its salts as constants, so no draw depends on the
   order in which cells are visited.

3. **A bit-exact TypeScript reference of every pass.** It is pure, part of
   `engine.ts`, and runs in Node. The server's verification and CPU replays
   use it.
4. **CI cross-checks the two.** A Playwright spec runs the GLSL passes on
   SwiftShader (and llvmpipe where available) against the TypeScript
   reference, with golden hashes per `BALANCE_VERSION`. The CPU benchmark of
   ADR 0014 gains a fixture for the reference.
5. **An on-device self-test.** At start the game runs a small set of test
   vectors on the GPU and compares each result with a hash baked in at build
   time. Together the vectors cover every state-relevant pass (movement,
   escape, division, combat, feed, weapons, pellets) and the written bounds
   of decision 1: energy at its maximum, the largest counts, and walls and
   zones at the grid's edges. They are taken from the CI cross-check's
   scenarios and take well under a second. If any hash differs, the device
   uses the CPU simulation for recorded, ranked and online play. The result
   is cached per device and GPU driver string, and the test runs again when
   either changes.
6. **Replays and the network know the ruleset.** A replay header and the
   online handshake name the simulation ruleset (`cpu` or `gpu-int`). Each
   seat offers the rulesets it can run, and the match takes `gpu-int` only
   if both offer it, otherwise `cpu`. This is settled in the handshake,
   before the first tick. Every seat can run `cpu`, so a match never fails
   over the ruleset.

   Ranked boards stay CPU-only until their policy is decided. Before step 8
   enables `gpu-int` for ranked play, either each ruleset gets its own
   boards, or one ruleset is chosen for all ranked entries.

   Decided with step 8 (the owner): one ruleset for all ranked entries,
   `gpu-int`. A ranked attempt is only taken from a `gpu-int` replay, so
   ranked play needs a device whose GPU passed the self-test. A device that
   failed it, or has no WebGL2, plays the `cpu` ruleset only, and offers
   only `cpu` online; `IntSimulation` replays and checks matches, it does
   not play them live.

## Consequences

- Recorded, ranked and online matches can run on the GPU on devices that
  pass the self-test. "Record local matches" can then be on by default
  without slowing local play.
- The movement changes slightly:
  - oblique moves are up to about 3.5% slower, at mid-angles;
  - diagonal steps are up to about 9 percentage points rarer;
  - the average direction gets more exact, where the float pick was biased
    by up to 4°.

  Together with the fixed-point energy rounding this needs a
  `BALANCE_VERSION` bump, new golden replays, and a new check of the medal
  limits for the GPU ruleset.

- Two rulesets stay in the game, each with its own balance checks and golden
  replays. Moving the CPU simulation to the claim/apply rules would leave
  one ruleset; that is a separate decision.
- Old mobile GPU drivers with integer bugs fall back to the CPU through the
  self-test. They cannot desync a match, but they lose GPU speed for
  recorded play.
- The server verifies GPU matches through the TypeScript reference. That
  costs more CPU than a CPU-ruleset match and has to fit ADR 0012's
  verification budget, so the reference gets a tuned version (occupied cells
  only, inlined hashing, possibly WASM).

## Rollout

Each step is a PR. Steps 1–5 change no gameplay while the deterministic path
sits behind a flag; step 8 switches it on.

1. Integer common code: draws, thresholds, Q-format uniforms on the CPU.
2. Movement, escape and division intents and apply, from the spike into
   production.
3. Combat and feed in fixed point, with written bounds.
4. Weapons and pellets as integers.
5. A deterministic CPU↔GPU data flow, as described in decision 2. This step
   carries the most risk.
6. The full TypeScript reference, the Playwright cross-check and golden
   hashes in CI.
7. The on-device self-test and the CPU fallback. As built:
   - `GridSimulation` (`state/grid-simulation.ts`) holds what both
     simulations run on the CPU - walls, zones, pellets, effects, the frame's
     uniforms and what a report means. `GpuSimulation` adds the shader
     passes; `IntSimulation` (`state/gpu-int/int-simulation.ts`) runs
     `intReferenceTick` and `intReport`, the report pass in TypeScript. So
     `IntSimulation` is the `gpu-int` ruleset on the CPU, bit for bit.
   - Since [#2790](https://github.com/WolfSoko/wol-sok-mono/issues/2790)
     these classes are gone: `GridWar` (`state/simulation/grid/grid-war.ts`) runs the
     bookkeeping over the `CellPasses` port, filled by
     `IntReferencePasses` (`intSimulation`) and the game's `GpuCellPasses`
     with integer or float rules (`gpuSimulation`). The names below are
     those of this record's time.
   - The self-test (`gl/gpu-self-test.ts`) plays one small whole match
     (`SELF_TEST_SCENARIO`: 48 x 32 cells, 16 ticks, every zone, a sliding
     wall, every weapon, pellets) through the real `GpuSimulation` and
     compares each tick's hash of state and scoreboard with
     `SELF_TEST_GOLDEN`. That checks the uniforms and pass order too, which
     separate test vectors would miss. The written bounds of decision 1 stay
     with the CI cross-check's `bound-extremes`. `GpuSelfTestService` runs it
     once per page session and keeps the verdict in `DeviceStorage`, keyed by
     test version, `BALANCE_VERSION`, renderer string and user agent.
   - `chooseSimulation` (`gl/simulation-choice.ts`) takes the integer GPU
     simulation for a GPU that passed, `IntSimulation` otherwise, and falls
     back to `IntSimulation` when a GPU simulation fails to start. It is
     behind the switch `DETERMINISTIC_SIMULATION`, on since step 8 (now the
     owner's toggle `deterministicSimulation`, ADR 0012, default on).
   - CI plays three whole-match scenarios through `GpuSimulation` on
     SwiftShader against `golden-gpu-sim.json`, which `sim-golden.spec.ts`
     keeps equal to `IntSimulation`'s hashes, and runs the self-test there.
   - Open for step 8: `IntSimulation` was too slow for live play here, at
     21-28 ms per tick at 320 x 180 cells in Node on a desktop (an earlier
     run measured about 70 ms), against 16.7 ms per tick at 60 ticks a
     second. Step 9 brought it to about 7-9 ms (see below); a phone is
     slower, so until it is measured on one, a device without a passing GPU
     (or before its verdict is in) should still offer only the `cpu`
     ruleset in the handshake, as decision 5 says.
8. Switch it on. Done:
   - `BALANCE_VERSION` is 6 and `NET_VERSION` `3/6` (the handshake changed
     too). The CPU's rules did not change: the CPU goldens keep their
     values under version 6.
   - Every simulation names its ruleset (`Simulation.ruleset`: `cpu`,
     `gpu-int`, or null for the float GPU one; since
     [#2801](https://github.com/WolfSoko/wol-sok-mono/issues/2801) one
     `Simulation.variant` names it, read by `rulesetOf`). Replay version 5
     (`GPU_INT_REPLAY_VERSION`, after ADR 0016 took 4 for the ladder) holds `gpu-int` matches, plain or evolved;
     `playReplay` plays them on `IntSimulation`. Old `gpu` recordings stay
     version 1 or 3, good for a ghost race only.
   - The handshake: each `hello` carries the rulesets the device offers
     (`r`), the host's `start` the agreed one (`agreedRuleset`: `gpu-int`
     only if both offer it), and a guest refuses a start on a ruleset both
     did not offer. `PlayerService` plays an online match on the agreed
     ruleset - the integer GPU passes, or `IntSimulation` should they fail
     to start, so the ruleset holds.
   - The ranked policy (decision 6): a stored replay with an attempt must
     be `gpu-int`. There is no ranked queue to gate yet; the matchmaking
     queue is casual (ADR 0010) and pairs any two devices, which agree on a
     ruleset in the handshake.
   - Local matches, recorded or not, play `gpu-int` where the GPU passed the
     self-test, `cpu` else (`chooseSimulation`). A software renderer does
     not count (`gpuTrusted`): SwiftShader passes the self-test but took
     about 460 ms a tick at 320 x 180, against 4.8 ms for the CPU's
     ruleset, so two such devices froze in an online `gpu-int` match (seen
     in CI, which has only SwiftShader). A GPU simulation that fails
     to start leaves the device on `cpu`, offering `cpu` only.
   - The golden replay has a `gpu-int` result as well
     (`golden-replay.spec.ts`), played on `IntSimulation`.
   - The medal limits stay as they are for now. A first look - normal bot
     against normal bot, three seeds, capped at 150 s, at the online grid -
     settles nothing: on Petri Dish the `cpu` ruleset won twice (50 s,
     106 s) and ran into the cap once, `gpu-int` ran into the cap all three
     times; on Corridors both ran into it every time. The limits were taken
     from hard against normal, which the engine cannot set per seat, so the
     real check is a playtest on a device that passed the self-test, and
     ranked `gpu-int` play. Revisit them before the boards open.
   - "Record local matches" is on by default, as is the switch.
   - The switch is on since the owner's real-device check passed
     (2026-10-24); the constant has since given way to the toggle's
     default (`FEATURE_TOGGLES.deterministicSimulation`). Before, while it was off, a device opted in with
     `?sim=gpu-int`. The override stays for later checks: `?sim=gpu-int`
     plays local matches on the integer GPU passes whatever the self-test
     said, `?sim=cpu` forces the CPU, `?sim=auto` clears it
     (`SimulationOverrideService`, kept in `DeviceStorage`); it changes
     local play only, never what a device offers online. The settings
     show the ruleset and the self-test's verdict under "Screen".
9. Tune the CPU reference for the server. Done for a first round, bit for
   bit (every golden unchanged):
   - the passes read module-local copies of their constants and helpers,
     as a CommonJS build reads every imported binding through a getter;
   - claim and apply keep a free-cell map per step, take the step's salts
     once and check the neighbours of inner cells without bounds tests;
     combat and feeding loop over typed neighbour tables, and feeding skips
     empty cells;
   - `IntSimulation` passes its reports through a ring of reused buffers
     and refills the painter's bacteria objects once per tick instead of
     building new ones every frame.

   A second round, bit for bit again (2026-12-06): an arena is 2-10 %
   bacteria, and the reference walked every cell of it about eight times a
   tick. A match on the CPU now plays `IntSparseTick`
   (`gpu-int/int-sparse-tick.ts`), which keeps the list of the cells
   holding a bacterium from pass to pass and from tick to tick and changes
   the one state in place: the hunt's counts, crushing, combat
   (`intCombatCells`), feeding (from the tick's records) and the report
   (`intSparseReport`) visit the bacteria and the cells the tick before
   left food or a record in, nothing else. Combat sums a bacterium's
   neighbours only once one of them is an enemy, and finds the pellets in
   reach by a bit mask per column and row; a claim step looks for a free
   neighbour of an inner cell before it works out where the cell is.
   `intReferenceTick` stays the port of the shaders, pass by pass over the
   whole arena, that the GPU is checked against;
   `int-sparse-tick.spec.ts` and `int-pinned.spec.ts` hold the two to the
   same states and reports. The golden replay (320 x 180) plays 1.4 times
   as fast, the bench's large map (640 x 360, the online grid) 2.1 times.

   `libs/features/lazy/bacteria-game/perf/int-simulation.bench.ts` prints the time per tick: in Node
   on a desktop 96 x 64 went from 3.5-4.7 ms to about 2 ms, 320 x 180 from
   21-28 ms to 7-9 ms. A phone and the server's runtime still need a
   measurement of their own.

10. Run the active area in deterministic matches too (2026-10-27): on the
    big maps (640 x 360) the passes ran over four times the cells of a
    base arena, though the colonies hold about a tenth of them, and a
    Galaxy S8+ played them at 15 frames a second. Decision 2's proof that
    the area covers everything that can change:
    - an empty cell with no bacterium around is a fixed point of every
      pass: all four channels stay 0 (the crush clears the record, the
      feeding recomputes the food);
    - the area (`GpuSimulation.updateArea`) holds the report's colony
      boxes grown by the reach of every tick since the report, its own
      tick included, since the report counts the bacteria after its combat
      and before they divided and moved (`reachSinceReport`), and the
      areas of the last `AREA_HISTORY` ticks, in which all three state
      textures are written empty again where the colonies left;
    - the whole arena runs for the first ticks of a match, whose textures
      hold the last match, and on every tick a wall shoves bacteria.

    So the passes would write empty over empty outside the area, and
    leaving it out changes no bit; the TypeScript reference still runs the
    whole arena. The device's self-test plays its last ticks on the area
    (`SELF_TEST_SCENARIO`, `GPU_SELF_TEST_VERSION` 2, so every device
    tests again), and the cross-check's `roomy` scenario plays a whole
    match with room to spare and a bar that stands still; the
    report's boxes grown by no reach fail it (from tick 6). The cell of
    spare reach per tick and the report's 8-cell blocks hide an area one
    tick short, so the proof above, not the check, keeps the reach right.

11. Work a bacterium's intent out once a step (2026-12-06), bit for bit
    (every golden unchanged). A step of escaping, dividing or moving was a
    claim and an apply pass, and both worked out what a bacterium wants:
    the claim pass for all eight neighbours of every free cell, the apply
    pass once more for each bacterium, so the unit vector, the hunt and
    the draws of `moveIntent` ran nine times where once would do. A step
    is now an intent pass, which writes every bacterium's intent (1 to 8,
    0 for none) into an R8UI texture, and an apply pass that settles the
    claims from it and writes the state: a free cell settles its own
    claim, a bacterium that of the cell it wants, which every intent's
    `freeAt` keeps free. The claims texture is gone, and the float passes
    run the same way.

    The apply pass asks for the intents up to two cells from a bacterium,
    so step 10's proof has to hold for the intents too, and does: every
    tick has a step (the division), and a step writes no intent over a
    cell without a bacterium, so the ticks of `AREA_HISTORY` clear what a
    step left before the area lets go of a spot.

    Measured on an Intel integrated GPU (ANGLE on Direct3D 11), the old
    and the new passes by turns in one page, a skirmish of four colonies
    through `gpuSimulation`: 640 x 360 takes 5.8 ms a tick where it took
    9.8, 1280 x 720 16.0 where it took 26.4 while a wall slides, and 9.4
    where it took 15.1 while none does, with the same state hash after 60
    to 200 ticks. SwiftShader plays the self-test in a third of the time.
    What a tick costs there now is memory, not arithmetic: a pass over
    1280 x 720 state texels takes about 0.7 ms whatever it computes. The
    next gain is fewer cells, not cheaper shaders: the whole arena still
    runs on every tick a wall shoves bacteria, which is every tick of a
    level whose walls drift.

12. Run the active area on the ticks a wall shoves bacteria too
    (2026-12-06), bit for bit (every golden unchanged). Step 10 ran the
    whole arena on those ticks, out of caution, not for a reason of the
    proof: an escape step is a claim step like a move, so an empty cell
    with no bacterium around is a fixed point of it too, it moves a
    bacterium one cell, and `recentReach` has counted a tick's escape
    steps since the area was first written. So a shove is reach like any
    other, and the area of such a tick holds every cell a bacterium may
    reach in it. On a level whose walls drift every tick ran the whole
    arena, escape steps and all; now it runs the area, grown by the shove.

    The self-test's one shove falls into the first ticks, which run the
    whole arena anyway, so it plays as before and
    `GPU_SELF_TEST_VERSION` stays. The cross-check gained the scenario
    `shoved`: room to spare and a bar that slides through a colony a
    cell every tick, 61 of its 86 shoving ticks on the area. An area
    with no reach on the ticks a wall shoves fails it (from tick 9) and
    no other scenario; with a bar that slides every third tick the areas
    of the ticks between hid that. A shove left out of the reach still
    passes, as an area one tick short does in step 10: the proof keeps
    the reach right.

    Measured as in step 11, against step 11's passes, with a bar that
    slides every tick: 1280 x 720 takes 16.6 ms a tick where it took
    30.9, 960 x 540 19.4 where it took 24.0, 640 x 360 6.1 where it took
    6.5 - four colonies an eighth of the arena's height in radius, whose
    grown boxes cover most of a small grid. The same state hash in every
    run.

13. Build the active area from the report's blocks, not the colonies'
    boxes (2026-12-06), bit for bit (every golden unchanged). A colony
    that reaches across the arena in a line, or left a few bacteria
    behind, had a box around all of it, and two such colonies the whole
    arena between them. The report already says which of its 8-cell
    blocks hold a bacterium (`blockCounts`), so the area (`ActiveArea`,
    `gl/active-area.ts`) is now those blocks grown by the same reach,
    on a lattice of half a block (a whole one on a grid more than 640
    cells wide), the reach rounded up to it, together with the lattice
    cells of the last `AREA_HISTORY` ticks. Step 10's proof asks for
    nothing more: the area still holds every cell a bacterium may have
    reached, since each is within the reach of the block it was counted
    in.

    The passes draw the area as rects, a scissored draw each, as before.
    A rect costs every pass a scissor and a draw, so the lattice cells
    are covered by few of them: a cover starts as a run of cells in a
    row and grows down the rows around the runs below it while that
    wastes fewer cells than a rect costs (`RECT_COST`, 4096 cells), and
    covers that are cheaper as one are merged, down to a dozen at most.
    A rect may so take in cells the area lacks, which changes nothing
    (empty over empty), and may overlap another, which changes nothing
    either (no pass reads the texture it writes); it never leaves a cell
    of the area out, which `active-area.spec.ts` checks cell by cell. A
    small grid ends up with a box or two as before, a big one with the
    shape of its colonies.

    The area as one mesh of exact rects, a single draw a pass, was built
    first and measured slower than the boxes: on an Intel integrated GPU
    the same rects took about a fifth longer as triangles than as
    scissored quads. The scissor stays, and with it the way the passes
    are drawn, so `GPU_SELF_TEST_VERSION` stays too.

    The cross-check's scenarios are small arenas, whose area is one rect;
    blocks grown by no reach fail `self-test`, `roomy` and `shoved` (the
    last two from tick 6), a cover that keeps its width as it grows down
    or a merge that drops a cover fail the spec and the cross-check, and
    an area without the last ticks fails the spec.

    In lab matches on the CPU simulation, the share of the arena the
    cell passes run on, boxes then blocks: Petri Dish 46 % and 46 %,
    Corridors 53 and 48, Expanse 40 and 35, Bloodstream 43 and 38,
    Leviathan 38 and 31, Root Network 38 and 35 on the normal grid, with
    two rects more at most (1.2 to 3.8 a tick where there were 1.0 to
    2.8); on the ultra grid (1280 x 720) Bloodstream 41 and 33,
    Leviathan 38 and 25, with six rects.

    Measured as in step 11, against step 12's passes, while another
    program held half the GPU, so by the median of the runs: four small
    colonies that stretch towards each other on 1280 x 720 take 9.2 ms a
    tick where they took 9.8 (16 runs each, the quartiles 9.1 to 9.6
    against 9.5 to 10.5); 960 x 540 takes 8.6 where it took 8.9, and
    640 x 360, a wall that drifts and colonies an eighth of the arena's
    height in radius show no difference beyond the runs' spread. The
    same state hash in every run.

The spike's code (integer movement shaders, the TypeScript reference, the
cross-check across SwiftShader, llvmpipe and Firefox) is not part of this
ADR. Steps 1–2 bring it into the repository, from `gl/spike/` on the spike
branch.
