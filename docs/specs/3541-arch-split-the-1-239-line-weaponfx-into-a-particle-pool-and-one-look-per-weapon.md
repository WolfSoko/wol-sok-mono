# #3541 Split `WeaponFx` into a particle pool and one look per weapon

Issue: [#3541](https://github.com/WolfSoko/wol-sok-mono/issues/3541)

## Goal

`libs/features/bacteria-rendering/src/lib/arena/weapon-fx.ts` (1,239 lines)
becomes the folder `arena/weapon-fx/`: `WeaponFx` keeps the ages, the clearing
and the order of the layers, and what one weapon looks like (burst colours,
sparks, marks while it acts, tint, what follows its fire) is one file. A new
weapon does not compile until it has a look.

## Non-goals

- No change to any look: the same marks, particles and tints for the same seed.
- No change to the engine, to `marks.ts`, or to how the two painters draw a
  `field` mark (their per-weapon patterns in `arena-renderer.ts` and the shape
  shader stay where they are).
- No new optimisation. Small allocations that exist today (`mix`, the pair
  `pointIn` returns) stay; none is added per frame.

## Files (`arena/weapon-fx/`)

| File                                                                                      | Holds                                                                            |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `weapon-fx.ts`                                                                            | `WeaponFx`, `WeaponFrame`: ages, clears, order of the layers, tint pool          |
| `weapon-look.ts`                                                                          | the types `WeaponLook`, `ActingLook`, `Aftermath`, `LookContext`, `EffectMoment` |
| `weapon-looks.ts`                                                                         | `WEAPON_LOOKS: Record<WeaponId, WeaponLook>`                                     |
| `toxin-bomb.ts`, `cryo-pulse.ts`, `agar-bloom.ts`, `biofilm-shield.ts`, `phage-strike.ts` | one weapon's colours and look                                                    |
| `particles.ts`                                                                            | the pool, the budget, emission, motion                                           |
| `particle-marks.ts`                                                                       | what each kind of particle is drawn as                                           |
| `burst.ts`                                                                                | the shared burst: its sparks and its marks                                       |
| `effect-moment.ts`                                                                        | `effectFade` and the layout seed of an effect                                    |
| `colony-tint.ts`                                                                          | `ColonyTint`, `TINT_MODES`, `tintApplies`, `WHOLE_COLONY`                        |
| `easing.ts`, `whites.ts`                                                                  | the easings and the two whites several files share                               |

## Decisions

1. **`WeaponLook` has two optional parts instead of special cases.**
   `acting` (marks and tint while the effect acts) is `null` for the phage
   strike, which acts for one frame; `aftermath` (`durationSec`, `start`,
   `marks`) is what stays in view after the fire and is `null` for the other
   four. The issue suggests an `onFire` hook; that alone would leave the
   strike's age list and its marks as a special case in `WeaponFx`.
   `WeaponFx` now keeps a list of aftermaths of any weapon.
2. **Looks are stateless constants; state stays in `WeaponFx` and
   `Particles`.** A look gets everything through `LookContext` (layers,
   particles, `unit`, `random`, time, frame length) and `EffectMoment`
   (place, seed, fade, elapsed time, owner's colour). `WeaponFx` holds one
   object of each and refills it, so a frame allocates none.
3. **The order of `random` calls is kept**: particles advance (with the
   sparks of arriving phages), then per fire the burst's sparks and the
   aftermath's start, then the effects, the aftermaths, the bursts and the
   particles' marks.
4. **The tint says whether it covers the whole colony** (`wholeColony`), so
   `WeaponFx` no longer asks for the mode `'shield'`.
5. **Marks are pinned by a snapshot recorded before the move.** A new spec
   plays a fixed sequence for each weapon, and one with all weapons, bots and
   a tight budget, and takes a digest of every mark, tint and particle count
   per block of 15 frames. It is committed first, against the old file; the
   refactoring moves the snapshot without changing it. Values are rounded to
   1/1000 before hashing, so a last-digit difference between engines does not
   matter. A look changed on purpose updates it with `-u`.
6. **No barrel.** Importers take each name from the file that defines it, so
   `weapon-fx.spec.ts` changes in its import statements only.

## Acceptance

- [ ] `weapon-fx.ts` contains no `WeaponId` literal; each weapon's look is one
      file and `WEAPON_LOOKS` is a full `Record<WeaponId, WeaponLook>`.
- [ ] No file of `arena/weapon-fx/` has more than about 300 lines.
- [ ] The snapshot per weapon recorded on the old file passes unchanged.
- [ ] `weapon-fx.spec.ts` passes unchanged but for its imports.
- [ ] `Particles` and each `WeaponLook` have specs that run without `WeaponFx`.
- [ ] Lint, `typecheck-specs`, the rendering lib's tests and the game's build
      pass.

## Open questions

None.
