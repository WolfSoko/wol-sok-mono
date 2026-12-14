# Spec #3427: keep the engine barrel out of the game's start

## Goal

A change to the engine (`@wolsok/feat-shared-bacteria-engine`) renames only
the scripts of `bacteria-game-remote` that hold or import engine code, not the
start's, so the PWA's service worker downloads less after an engine release.
The start (the scripts `index.html` loads and their static imports) holds no
engine code beyond the site's paths, the engine's English texts and the type
guards, and a build check keeps it so.

## Findings (measured on `main` at 31ccd61)

#3393's method: build `bacteria-game-remote:esbuild:production`, change
`DEFAULT_CROSSHAIR_SPEED` in `state/levels/levels.ts`, build again, sum the
sizes of the renamed `*.js`.

|        | renamed                   | start                                  |
| ------ | ------------------------- | -------------------------------------- |
| `main` | 58 of 86 scripts, 3.32 MB | 22 scripts, 924 kB, 109 engine sources |

The start reaches the engine's main entry in four ways, not three:

1. `app.routes.ts` and the lib's `support/site-footer.component.ts` (paths);
2. the lib's `i18n/texts/dictionaries.ts` (`ENGINE_EN`, through
   `@wolsok/feat-lazy-bac-game/texts`, which `app.config.ts` provides);
3. `support/install-offer.service.ts` (`isObject`);
4. the same service's `DeviceStorage`: it sits in `storage/game-storage.ts`,
   whose `GameStorage` factory imports `GameCloud` and with it every
   Firebase backend of the game, each importing the engine.

esbuild cannot drop the barrel's unused modules: the lib is reached through
a `tsconfig` path, so no `package.json` `sideEffects` applies (#3427 tried
it). Every chunk that imports a renamed chunk is renamed too, since esbuild
hashes the names of the chunks a chunk imports.

## Non-goals

- No change to what the game does, its texts, routes or storage keys.
- The game's own chunk, the rendering chunk, `main` (it names the lazy
  chunks) and the chunks of the engine itself still rename on an engine
  change; that is their content.
- No change to the federation setup beyond listing the new entries where the
  engine's entries are listed.

## Decisions

1. **Three narrow engine entries**, ng-packagr secondary entries like
   `/cloud` and `/gpu` (`<entry>/ng-package.json`, a `tsconfig.base.json`
   path), each re-exporting one folder or file:
   - `@wolsok/feat-shared-bacteria-engine/site` (`src/site.ts`): everything
     of `lib/site/` (`legal-links.ts`, `watch-links.ts`);
   - `@wolsok/feat-shared-bacteria-engine/texts` (`src/texts.ts`):
     `ENGINE_EN` of `lib/i18n/engine-texts.ts`;
   - `@wolsok/feat-shared-bacteria-engine/guards` (`src/guards.ts`):
     `isObject`, `isInteger` of `lib/state/is-object.ts`.
     Reason: what the start needs is plain data and two functions without
     imports; one entry per concern, so no start file drags in another.
2. **One home per name.** The main entry stops exporting those names, and
   every consumer (game lib, admin, functions, app, tools) imports them from
   the new entry. `entries.spec.ts` checks that the main entry exports
   nothing declared in those files and that each new entry exports only its
   own. Reason: the rule the engine already follows for `/cloud` and `/gpu`;
   a name exported twice invites the barrel back in.
3. **`DeviceStorage` leaves `game-storage.ts`.** The contract (`watch`,
   `write`, `update`, `UpdateOptions`) moves into `storage/stored-values.ts`
   (`abstract class StoredValues`, no decorator); `GameStorage` (cloud
   factory) and `DeviceStorage` (`storage/device-storage.ts`, local storage)
   both extend it. `LocalGameStorage` implements `StoredValues`. Reason: the
   install offer at start reads only the device's settings; it must not
   import the cloud. No DI token changes, so every spec's providers stay.
4. **`CloudConnection` holds the connected project** (`storage/cloud-connection.ts`,
   root service: `use`, `take`, `current`, with the "set up after the game
   started" check that `GameCloud.use` had). `provideGameCloud` pushes into
   it instead of into `GameCloud`; `GameCloud` takes the connection from it
   (`use` stays as a delegate for the specs). `/start` re-exports it, so
   esbuild places its few hundred bytes in a start chunk. Reason: otherwise
   it lands in the cloud's chunk, and the chunk with the Firebase SDK
   (854 kB, where `provideGameCloud` lands) imports that chunk and is
   renamed on every engine change. Measured: +0.4 kB start, −854 kB renamed.
5. **Build guard** in `tools/bacteria-game/check-stable-chunks.mjs` (already
   run by the production `build`), two more rules:
   - no script loaded at start (`eagerScripts`) holds an engine source
     outside `lib/site/`, `lib/i18n/` and `lib/state/is-object.ts`;
   - no script holding a `@firebase/*` source imports a script holding an
     engine source.
     Both exit 1 with the offending scripts and sources; its spec covers them on
     `dist-fixture` folders. Reason: lint sees only direct imports; the chains
     above were all indirect.
6. Docs: the engine's `CLAUDE.md` (entries), the root `CLAUDE.md` (the
   engine's entries in the federation section, the game's start), and
   `workspace-federation.js` skips the new entries with the others.

## Acceptance

1. With #3393's method an engine constant change renames at most 1.9 MB
   (prototype: 34 of 88 scripts, 1.83 MB, down from 3.32 MB).
2. The start does not grow: at most 924 kB (prototype: 729 kB, 22 scripts).
3. No start script holds an engine source outside the three entries' files;
   the production `build` fails when one does, and when a Firebase chunk
   imports an engine chunk.
4. The engine's main entry no longer exports the names of the three entries;
   `entries.spec.ts` fails if it does.
5. `npx nx affected -t lint,lint-templates,test,typecheck-specs,build` is
   green; the game still syncs progress (the emulator e2e runs in CI).

## Open questions

- The issue estimated 1.6 MB. The remaining renames are the game's own
  chunk (810 kB), rendering (217 kB), `main` (168 kB), the engine (157 kB)
  and lazy chunks importing the engine: their content or imports change.
  Accept 1.9 MB as the bound?
