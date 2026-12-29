# Plan #3541: `WeaponFx` split into a particle pool and one look per weapon

Spec: `docs/specs/3541-…-one-look-per-weapon.md`. One PR. Paths are under
`libs/features/bacteria-rendering/src/lib/arena/`. Before each commit: the
lib's Jest, `lint` and `typecheck-specs`, and oxfmt on the touched files.

1. **Pin the marks.** `weapon-marks.spec.ts` with its snapshot, recorded on
   the untouched `weapon-fx.ts`. Commit
   `test(feat-bacteria-rendering): pin the marks of every weapon`.
2. **Folder, particles and burst.** Move `weapon-fx.ts` and both specs into
   `weapon-fx/`; take out `colony-tint.ts`, `easing.ts`, `whites.ts`,
   `particles.ts` with a spec (budget, reuse, phages turning into sparks) and
   `particle-marks.ts`; update the importers. Commit
   `refactor(feat-bacteria-rendering): give the weapons' particles a pool of
   their own`.
3. **One look per weapon.** `weapon-look.ts`, `weapon-looks.ts` with a spec,
   the five weapon files, `burst.ts`, `effect-moment.ts`; `WeaponFx` asks the
   record. Commit `refactor(feat-bacteria-rendering): one look per weapon`.
4. **Verify.** Snapshot unchanged since task 1 (`git diff -M`), `wc -l`, no
   weapon literal in `weapon-fx.ts`, frame time of `update()` before and after
   with a scratch script, build of `bacteria-game-remote`.
5. **PR** `Closes #3541`, review by a fresh subagent, merge request.
