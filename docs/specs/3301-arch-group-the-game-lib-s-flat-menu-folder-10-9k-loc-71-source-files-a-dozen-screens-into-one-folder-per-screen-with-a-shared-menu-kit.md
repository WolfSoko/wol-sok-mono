# Spec: group the game lib's flat `menu/` folder into one folder per screen with a shared `menu/kit` ([#3301](https://github.com/WolfSoko/wol-sok-mono/issues/3301))

## Goal

`libs/features/lazy/bacteria-game/src/lib/menu/` holds 71 source files of
about a dozen screens side by side, plus the widgets they share. Give every
screen a folder of its own, put what several screens share into `menu/kit/`,
and move the non-UI helpers that other folders need out of `menu/`, so the
folder's boundaries are visible and checked. Structure only: no behaviour,
text, style or bundle change.

## Non-goals

- No change to what a screen does or shows, and no new lazy chunk per
  screen (that needs the boundaries first, it is not part of this issue).
- `storage/` stays where it is ([#3218](https://github.com/WolfSoko/wol-sok-mono/issues/3218) moves it, still `status:idea` with no
  open PR, so the two do not rewrite the same imports at once).
- No public API change: nothing in `menu/` is exported from the lib's
  `index.ts` or an entry point.

## Steps (one PR each, all "Part of #3301")

The issue plans four steps, each its own PR (guideline G9). Step 1 was
merged in [#3302](https://github.com/WolfSoko/wol-sok-mono/pull/3302) and
deployed in 74.196.1, step 2 in
[#3312](https://github.com/WolfSoko/wol-sok-mono/pull/3312) and 74.198.1,
step 3 in [#3370](https://github.com/WolfSoko/wol-sok-mono/pull/3370) and
74.213.2; step 4 is specified below. After each deployed step
but the last the issue goes back to `status:create-spec`, and the next
end-to-end session starts the next step from this spec.

1. **`menu/kit/`**: move `screen-header.component.{ts,scss,spec.ts}`,
   `_screen.scss`, `dna-helix.component.ts`,
   `achievement-icon.component.{ts,spec.ts}` and
   `achievement-count.component.ts` into `menu/kit/`, and rewrite every
   import, `@use` and comment that names them.
2. **Helpers out of `menu/`**: `play-modes.ts` to `flow/play-modes.ts`,
   the `DailyCard` type of `menu-cards.ts` to a file of its own,
   `flow/daily-card.ts`; `evolution-look.ts` to
   `colony-colors/evolution-look.ts`. `flow/` and `weapon-pad/` then import
   no TypeScript from `menu/`, and `state/`, `net/` and `storage/` import
   none already (see the step-2 decisions below).
3. **One folder per screen group**: `menu/main/` (with `bacterium/` below
   it), `menu/new-game/` (with `online/` below it), `menu/colony/`,
   `menu/profile/`, `menu/friends/`, `menu/achievements/`,
   `menu/settings/`, `menu/help/`; the two widgets still shared go to
   `menu/kit/` (see the step-3 decisions below for where this departs from
   the issue's list).
4. **The guard**: a spec (or an oxlint `no-restricted-imports` override)
   that keeps the direction: screens import `menu/kit` and sibling domain
   folders, never another screen folder; folders outside `menu/` import only
   `menu/kit` and the screen components `bacteria-game.component.ts` mounts.

## Decisions

1. **The kit holds exactly the five widgets the issue names.** They are the
   ones that more than one screen or a folder outside `menu/` uses today:
   `ScreenHeaderComponent` (most screens, `boards/`, `replays/`),
   `_screen.scss` (every screen's stylesheet and the stylesheets of the
   stage, the HUD and the in-match widgets), `DnaHelixComponent`
   (`dna-counter`, `my-colony`, `evolution`, `winner-info`),
   `AchievementIconComponent` (`achievements`, `winner-info`) and
   `AchievementCountComponent` (`achievements`, `profile-card`). Reason:
   the issue's list; a widget only one screen uses moves with that screen in
   step 3. The rule, not a count, decides membership in later steps
   (step 3 adds two more, Decision 15).
2. **`git mv`, not copy and delete**, so `git log --follow` keeps each
   file's history.
3. **`@use 'kit/screen'` keeps the namespace.** Sass names a module after
   the last segment of its URL, so `@use 'kit/screen'` (and
   `'../menu/kit/screen'`, `'menu/kit/screen'`) still exposes it as
   `screen.`; no rule body changes. Inline `styles` that `@use 'screen'`
   resolve against their component's file, as the stylesheets do:
   `achievement-count` moves next to `_screen.scss` and keeps its line,
   `dna-counter` stays and takes `kit/screen`.
4. **Specs move with their files** and keep their relative imports; the
   lib's `src/testing/` is untouched (it imports `menu/level-preview.service`,
   which step 3 moves).
5. **Comments and docs follow the move**: every comment that names
   `menu/_screen.scss` (the lib's `bacteria-game.component.scss`,
   `winner-info/winner.component.scss`, and the functions'
   `site/layout.ts`) names `menu/kit/_screen.scss`. The root `CLAUDE.md`
   names the icon component and its spec by file name only, so it stays.
6. **Proof of "no bundle change"**: the production build of
   `bacteria-game-remote` before and after the move gives the same script
   sizes and the same CSS; the differences are only in hashes, minified
   names, debugIds and map paths. Reason: the issue asks for unchanged
   budgets, and a move is never byte-identical in this build: chunk hashes
   and the Sentry debugIds follow the source maps, which name the moved
   paths, and esbuild may give a local a different minified name. Equal
   sizes per script (compared as a multiset, since the names carry the
   hashes) and equal CSS show that no import order and no code changed.

## Acceptance (step 1)

1. `menu/kit/` holds the five widgets (with `screen-header`'s stylesheet and
   the two specs); none of them is left at `menu/`'s top level.
2. No source or config file under `apps/`, `libs/` or `tools/`, and no
   `CLAUDE.md`, imports, `@use`s or names the old paths
   (`menu/screen-header.component`, `menu/screen`, `menu/_screen.scss`,
   `menu/dna-helix.component`, `menu/achievement-icon.component`,
   `menu/achievement-count.component`, or `./`-relative forms of them from
   inside `menu/`).
3. `npx nx run-many -t lint,lint-templates,test,typecheck-specs -p
   feat-lazy-bacteria-game` is green.
4. `npx nx build bacteria-game-remote` is green within its budgets, with the
   same script sizes and CSS as the build of `main` before the move,
   differences only in hashes, minified names, debugIds and map paths
   (Decision 6).

## Decisions (step 2)

7. **`play-modes.ts` moves whole, to `flow/play-modes.ts`.** It holds the
   play kinds, the steps of a new game, which steps a kind goes through
   (`stepsOf`) and who plays in it (`opponentOf`), which `flow/play-flow.ts`
   and `flow/play-kind.ts` decide matches by; its table of names, blurbs
   and icons (`PLAY_MODES`, `STEP_LABELS`) is the catalog of those same
   kinds, imports nothing but `state/game.states` and the text keys, and
   splitting it would leave two files that change together. Only
   `new-game.component` and its spec import it from `menu/` after the move.
   `git mv` keeps its history (Decision 2).
8. **`DailyCard` gets a file of its own, `flow/daily-card.ts`.**
   `PlayFlow.dailyCard` builds it, `new-game.component` shows it, and
   `menu-cards.ts` formats its line (`dailyNoteText`). A file of its own
   keeps `menu-cards.ts` and `new-game.component` from importing all of
   `play-flow.ts` for a type, and gives `flow/` the
   definition of what it produces. `dailyNoteText` and the level cards
   stay in `menu-cards.ts`, which imports the type from `flow/`, the
   direction the guard of step 4 allows (screens take domain folders).
9. **`evolution-look.ts` moves to `colony-colors/evolution-look.ts`** as the
   issue names: it reads only the engine (genes, weapons, `clamp`), the rendering
   lib's `Rgb` and the text keys, and `weapon-pad/` takes `weaponKeys` from
   it. Its users in `menu/` (`evolution`, `new-game`, `colony-preview`,
   `evolution-fx` and the evolution spec) take `../colony-colors/…`. It has
   no spec of its own; `evolution.component.spec.ts` covers `geneKeys` and
   `weaponKeys` and keeps running.
10. **Stylesheets stay out of step 2.** `weapon-pad.component.scss` still
    `@use`s `../menu/kit/screen`, as do stylesheets in eight other folders
    outside `menu/` (`boards/`, `boost-pad/`, `colony-colors/`, `guest/`,
    `rank/`, `replays/`, `social/`, `winner-info/`) and three at the lib's
    root (`_menu-banner.scss`, the stage's and the HUD's); that is styling, not
    a TypeScript dependency, and step 1 left the tokens in `menu/kit` on
    purpose. Whether they move to a lib-level stylesheet is the open
    question below, decided in step 4's spec update before the guard is
    written. Step 2's acceptance therefore counts TypeScript imports.
11. **Docs follow the move**: the lib's `README.md` links
    `menu/play-modes.ts` and gets `flow/play-modes.ts`.

## Acceptance (step 2)

1. `menu/` holds no `play-modes.ts` and no `evolution-look.ts`, and
   `menu-cards.ts` no `DailyCard`; `flow/play-modes.ts`,
   `flow/daily-card.ts` and `colony-colors/evolution-look.ts` hold them.
2. No TypeScript file in `flow/`, `state/`, `net/`, `storage/` or
   `weapon-pad/` imports from `menu/` (`grep -rn "/menu/"` over those
   folders' `.ts` files is empty); the lib's `README.md` names the new path.
3. `npx nx run-many -t lint,lint-templates,test,typecheck-specs -p
   feat-lazy-bacteria-game` is green.
4. `npx nx build bacteria-game-remote` is green within its budgets, with the
   same script sizes and CSS as the build of `main` before the move,
   differences only in hashes, minified names, debugIds and map paths
   (Decision 6).

## Decisions (step 3)

12. **Where each file goes.** Paths relative to `menu/`; `{…}` lists the
    extensions that exist (`ts`, `html`, `scss`, `spec.ts`).

    | Folder             | Files                                                                                                                                                                                                                                                                      |
    | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
    | `main/`            | `main-menu.component.{ts,html,scss,spec.ts}`, `bacterium-menu.component.{ts,html,scss,spec.ts}`, the folder `bacterium/`                                                                                                                                                   |
    | `new-game/`        | `new-game.component.{ts,html,scss,spec.ts}`, `level-map.component.{ts,html,scss,spec.ts}`, `level-card.component.{ts,html,scss}`, `level-preview.component.{ts,html,scss}`, `level-preview.service.{ts,spec.ts}`, `mission-list.component.{ts,html,scss}`, `menu-cards.ts` |
    | `new-game/online/` | `online-lobby.component.{ts,html,scss,spec.ts}`, `online-room.component.{ts,html,scss,spec.ts}`                                                                                                                                                                            |
    | `colony/`          | `my-colony.component.{ts,html,scss,spec.ts}`, `evolution.component.{ts,html,scss,spec.ts}`, `evolution-fx.{ts,spec.ts}`, `colony-preview.component.{ts,spec.ts}`, `weapon-demo.component.{ts,scss}`                                                                        |
    | `profile/`         | `profile.component.{ts,html,scss,spec.ts}`, `profile-card.component.{ts,html,scss,spec.ts}`, `account.component.{ts,spec.ts}`, `profile-curtain.component.{ts,spec.ts}`, `profile-gate.{ts,spec.ts}`                                                                       |
    | `friends/`         | `friends-screen.component.{ts,html,scss,spec.ts}`                                                                                                                                                                                                                          |
    | `achievements/`    | `achievements.component.{ts,html,scss,spec.ts}`                                                                                                                                                                                                                            |
    | `help/`            | `help.component.{ts,html,scss,spec.ts}`                                                                                                                                                                                                                                    |
    | `settings/`        | `settings.component.{ts,html,scss,spec.ts}`, next to the sub-pages already there                                                                                                                                                                                           |
    | `kit/`             | `dna-counter.component.ts`, `swarm.component.{ts,scss,spec.ts}`                                                                                                                                                                                                            |

    File names stay as they are (`main/main-menu.component.ts`,
    `friends/friends-screen.component.ts`): renaming would change the
    selectors' files for no structural gain, and a move plus a rename is
    harder to follow in `git log --follow`.

13. **`bacterium/` goes below `main/`, not `colony/` as the issue
    proposes.** Only `main-menu` and `bacterium-menu` import it: it is the
    3D bacterium that carries the main menu's action buttons
    ([#3194](https://github.com/WolfSoko/wol-sok-mono/issues/3194)), and no
    colony screen uses it. Below `colony/` it would make `main/` import
    another screen folder.
14. **The online lobby and room go below `new-game/`, as `new-game/online/`,
    not to a sibling `menu/online/`.** The lobby is a tab of the new-game
    screen (`new-game.component.html` mounts
    `feat-lazy-bac-game-online-lobby`; `bacteria-game.component` mounts
    neither), and the room shows the new-game group's level card, level
    preview and `levelCard()`. As siblings, `new-game/` would import
    `online/` for the lobby and `online/` would import `new-game/` for the
    level widgets: the cross-screen imports step 4's guard forbids.
    Nested, both directions stay inside one screen group.
15. **Two more widgets join `menu/kit/`, by Decision 1's rule.**
    `dna-counter.component.ts` is used by three screen groups (main menu, my
    colony, evolution); `swarm.component` is no screen's own but the living
    background `bacteria-game.component` mounts behind every menu screen.
    `dna-counter`'s inline `@use 'kit/screen'` becomes `@use 'screen'`, as
    `achievement-count` has it next to `_screen.scss`. The level widgets
    stay in `new-game/`: after Decision 14 only that group uses them.
16. **The profile group holds the curtain and the gate.**
    `profile-curtain.component` (mounted by `bacteria-game.component`
    around the screens) and `profile-gate.ts` (the service it and
    `bacteria-game.component` inject) hold the menu back until the player
    has a profile; they move with `profile`, `profile-card` and `account`.
    How the guard admits outside imports of a service (the gate) and of a
    component no shell mounts (`winner-info/` takes
    `new-game/online/online-room.component` for the rematch room) is
    decided in step 4's spec update.
17. **`settings.component` joins its own `settings/` subfolder**, which
    already holds the sub-pages it mounts; `settings/settings-page.scss`
    keeps `@use '../kit/screen'`.
18. **Every relative path is resolved, not edited by hand.** For each
    moved file and each file importing one, every relative specifier (TS
    `import`/`export … from`, `import()`, `jest.mock`, SCSS `@use`,
    `templateUrl`/`styleUrl`) is resolved against the old tree and written
    again from the new place. Moving whole groups keeps `templateUrl` and
    `styleUrl` at `./`; the stylesheets one level deeper take
    `@use '../kit/screen'` (`new-game/online/` takes `'../../kit/screen'`).
    The lib's `src/testing/fake-preview-renderer.ts` takes
    `menu/new-game/level-preview.service`.
19. **Docs and comments follow the move**: the lib's `README.md` links
    (`my-colony`, `new-game`, `level-map`), the lib's `CLAUDE.md`
    (`bacterium-menu`, `bacterium/bacterium-items.ts`), the root
    `CLAUDE.md` (`menu/mission-list.component.ts`) and the comment in
    `busy/bacteria-spinner.component.ts` (`menu/swarm.component.ts`).
    The watch entry's `no-restricted-imports` override in `.oxlintrc.json`
    bans `**/menu/**` instead of `**/menu/*`: oxlint matches `*` within one
    segment, so the old glob covered only files at `menu/`'s top level
    (none after the move, and `menu/kit/` already escaped it since step 1).
    Older specs and plans keep their history.

## Acceptance (step 3)

1. `menu/` holds no file at its top level, only the folders `kit/`,
   `main/`, `new-game/`, `colony/`, `profile/`, `friends/`,
   `achievements/`, `help/` and `settings/`, each with the files of
   Decision 12.
2. No file of a screen folder imports another screen folder: no relative
   specifier (TS or SCSS, specs included) in `menu/<group>/` resolves into
   another group of Decision 12; they resolve only into their own group,
   `menu/kit/` or folders outside `menu/`. Checked by resolving every
   specifier, since the lib has folders of the same names outside `menu/`
   (`settings/`).
3. No source or config file under `apps/`, `libs/` or `tools/`, and no
   `CLAUDE.md` or `README.md`, names a moved file at its old path
   (`menu/<file>` for any file of Decision 12), and no config glob that
   guards `menu/` stops at its top level (`.oxlintrc.json`, Decision 19).
4. `npx nx run-many -t lint,lint-templates,test,typecheck-specs -p
   feat-lazy-bacteria-game` is green, with as many tests as on `main`.
5. `npx nx build bacteria-game-remote` is green within its budgets, with the
   same script sizes and CSS as the build of `main` before the move,
   differences only in hashes, minified names, debugIds and map paths
   (Decision 6).

## Decisions (step 4)

20. **The guard is a spec, not an oxlint override.**
    `src/lib/menu-boundaries.spec.ts` (at the lib's root, since `menu/`
    keeps no file at its top level) reads every `.ts` and `.scss` file of
    the lib's `src/`, resolves each relative specifier against the file's
    folder and checks where it lands. Reasons:
    - `no-restricted-imports` matches the specifier's text, not the file it
      names. The lib has folders of the same names inside and outside
      `menu/` (`settings/`): `../settings/…` is a screen group from
      `menu/main/` and the lib's own `settings/` from `hud/`, which a glob
      on the text cannot tell apart.
    - oxlint reads only TypeScript, so SCSS `@use`, inline styles,
      `templateUrl` and `styleUrl` would stay unchecked; the lib's specs
      have the rule switched off (an override in `.oxlintrc.json`).
    - An override replaces the rule's options of earlier ones, so each of
      the eight group overrides would repeat the texts pattern (#3342), and
      `.oxlintrc.json` is an input of every project's `lint`, while the
      spec is an input of this lib's `test` only.

    It runs in Jest's `node` environment and finds TypeScript imports with
    `ts.preProcessFile` (static, side-effect and dynamic imports and
    `export … from`, without comments); `jest.mock` (and `doMock`,
    `requireActual`, `requireMock`), `templateUrl`, `styleUrl(s)` and Sass
    `@use`/`@forward`/`@import` (in `.scss` files and inline `styles`,
    every URL of an `@import` list) by pattern, after dropping whole-line
    `//` comments. Sass has no load paths in this build, so a Sass URL
    resolves against its file, as Sass does.

21. **What the spec checks.** A file under `menu/` belongs to the folder
    of its first segment: `kit` or one of the eight screen groups of
    Decision 12 (`new-game/online/` belongs to `new-game`, `main/bacterium/`
    to `main`).
    1. `menu/` holds no file at its top level.
    2. A screen group's files (specs included) reach into `menu/` only
       within their own group or `menu/kit/`.
    3. `menu/kit/`'s files reach no screen group.
    4. A production file outside `menu/` reaches into `menu/` only
       `menu/kit/` or an entry of Decision 22, and only as one of that
       entry's importers.
    5. No file in `flow/`, `state/`, `net/`, `storage/` or `weapon-pad/`
       reaches into `menu/` at all (the issue's acceptance 2, now for
       stylesheets too, after Decision 23).
    6. Every importer Decision 22 lists still imports its entry, so the
       list cannot outlive the code.

    Each failure names the file, the specifier and the rule.

22. **Outside `menu/`, the screen groups are reached through named
    entries.** The spec holds the table; each entry names the production
    files that may import it:

    | Entry (in `menu/`)                                                                                                                                                                                                                                                                  | Importers (in `lib/`)             | Why                                                                     |
    | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------- |
    | `main/main-menu.component`, `new-game/new-game.component`, `colony/my-colony.component`, `colony/evolution.component`, `profile/profile.component`, `friends/friends-screen.component`, `achievements/achievements.component`, `help/help.component`, `settings/settings.component` | `bacteria-game.component.ts`      | the screens the shell mounts                                            |
    | `profile/profile-curtain.component`                                                                                                                                                                                                                                                 | `bacteria-game.component.ts`      | the shell mounts it around the screens                                  |
    | `profile/profile-gate`                                                                                                                                                                                                                                                              | `bacteria-game.component.ts`      | the shell injects the gate to hold the menu back until a profile exists |
    | `new-game/online/online-room.component`                                                                                                                                                                                                                                             | `winner-info/winner.component.ts` | the rematch room after an online match                                  |

    The gate is a service, not a screen, but it is the profile group's
    public face: the curtain and the shell share it. The online room stays
    in `new-game/online/` (Decision 14: it shows the group's level card
    and preview, so it cannot join `menu/kit/`), and the winner card is
    its one outside user. A new outside import of a screen is a new row,
    reviewed as such.

23. **The shared tokens move out of `menu/kit/` to the lib's root, as
    `src/lib/_screen.scss`**, beside the lib's other shared partials
    (`_colony.scss`, `_pad.scss`, `_menu-banner.scss`). Thirteen
    stylesheets outside `menu/` use it (the stage, the HUD bar, the menu
    banner, `boards/`, `boost-pad/`, `colony-colors/`, `guest/`, `rank/`,
    `replays/`, `social/`, `weapon-pad/`, `winner-info/`): it is the
    game's look, not a menu widget. The name stays `_screen.scss`, so
    Sass still names the module `screen.` and no rule body changes; only
    the `@use` URLs do (`'screen'` at the lib's root, `'../screen'` one
    folder down, `'../../screen'` from `menu/<group>/` and `menu/kit/`,
    `'../../../screen'` from `menu/new-game/online/`). `git mv` keeps its
    history; its opening comment says it serves the screens, the stage
    and the in-match widgets. Comments naming `menu/kit/_screen.scss`
    follow (`bacteria-game.component.scss`, `winner.component.scss`, the
    functions' `site/layout.ts`, the remote's `delete-account.html`).
24. **Test code outside `menu/` is exempt from rule 4.** A spec, a fake
    in `src/testing/`, `src/testing.ts` or `src/test-setup.ts` reaches
    the file it tests or stands in for (`bacteria-game.component.spec.ts` takes the shell's screens and the
    gate, `src/testing/fake-preview-renderer.ts` the level preview's
    service); none of it ships. Inside `menu/` specs count (rule 2), as in
    step 3's acceptance.
25. **The lib's `CLAUDE.md` gets a section on the menu's folders**: the
    eight screen groups and the kit, the direction, the entries, and that
    `menu-boundaries.spec.ts` keeps them, so the next screen lands in a
    folder of its own and a new outside import updates the table.
26. **Proof of "no bundle change"**, adapted from Decision 6 after the
    build showed why sizes cannot hold here. The global CSS stays
    byte-identical and so does every component's inlined CSS, since the
    tokens' text and every rule body stay. But each inlined stylesheet
    ends with the name of its source map, `<component>-<hash>.css.map`,
    whose hash follows the map's content, and the map names
    `_screen.scss` by its path: moving the partial renames the maps of
    the 34 components that use it, which changes those modules' text, and
    the bundler then orders a few modules of the large shared chunks
    differently and gives some locals other minified names. A
    comment-only edit of `menu/kit/_screen.scss` on `main` shifts the
    same chunks the same way (945,077 to 947,067 bytes), so this is the
    build's naming, not a code or structure change. The proof is
    therefore: CSS byte-identical, every component's inlined CSS
    identical with the map names masked, the same number of scripts with
    the same source files per chunk, budgets green; sizes may differ only
    where module order and minified names follow those map names.
    Steps 1 to 3 reported equal sizes; a move of a stylesheet cannot promise them.

## Acceptance (step 4)

1. `src/lib/menu-boundaries.spec.ts` checks rules 1 to 6 of Decision 21
   with the entries of Decision 22, and passes. Each rule fails on a
   deliberate breach (a screen importing another screen, the kit importing
   a screen, an outside file importing a non-entry, `weapon-pad/` taking a
   `menu/` file, a stale importer), tried once by hand and listed in the
   PR.
2. `src/lib/_screen.scss` holds the tokens; `menu/kit/` has no
   `_screen.scss`, and no stylesheet or inline style anywhere names
   `kit/screen`; no file outside `menu/` `@use`s anything in `menu/`.
3. No source, config or doc file under `apps/`, `libs/` or `tools/`, and no
   `CLAUDE.md`, names `menu/kit/_screen.scss` (older specs and plans keep
   their history).
4. `npx nx run-many -t lint,lint-templates,test,typecheck-specs -p
   feat-lazy-bacteria-game` is green, with `main`'s tests plus the new
   spec's.
5. `npx nx build bacteria-game-remote` is green within its budgets, with
   the same CSS, the same inlined component CSS (map names masked) and
   the same scripts and source files per chunk as the build of `main`;
   script sizes differ only by module order and minified names
   (Decision 26).

## Acceptance (whole issue, from #3301)

- `menu/` has no source file at its top level except an optional
  `index.ts` (step 3, with no `index.ts`).
- No file in `flow/`, `state/`, `net/`, `storage/` or `weapon-pad/`
  imports from `menu/` (step 2 for TypeScript, step 4 for `weapon-pad`'s
  stylesheet, Decision 23, and kept by rule 5 of Decision 21).
- No screen folder imports from another screen folder, checked by a spec
  (step 4, Decisions 20 and 21).
- Lint, templates, tests, spec typecheck and the game's build green with
  unchanged budgets (every step).

## Open questions

None left. Step 4 decided the two that steps 1 to 3 left open: the guard is
a spec (Decision 20), and the tokens live at the lib's root (Decision 23).
