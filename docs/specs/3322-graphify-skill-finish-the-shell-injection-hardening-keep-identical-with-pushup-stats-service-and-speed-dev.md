# #3322 graphify skill: finish the shell-injection hardening

## Goal

The vendored graphify skill (`.claude/skills/graphify/`) puts no dynamic value
into shell or Python source, carries the upstream logic fixes the owner asked
for (requests 2104, 2106, 2107), and is byte-identical with the copies in
wolfsoko-org/speed-dev and wolfsoko-org/pushup-stats-service.

## State found

- This repo still has the 0.9.65 skill with the partial hardening of PR #3320.
- speed-dev did the work for all three repos: PR #394 upgraded to graphifyy
  0.9.123 and finished the hardening (every place listed in #3322, labels as
  JSON through `os.environ`, a `case`-checked integer budget, the nonce
  terminator `GRAPHIFY_EOF_NONCE`, the "Graphify Cloud (hosted)" section cut),
  and PR #395 closed the review's logic gaps (PDF/image coverage, version
  check against `.graphify_version`, `--update` on `./raw`, empty export
  flags, short query terms, multi-repo loop, stale partial list, symlinked
  root). #395 asks pushup-stats-service and wol-sok-mono to copy the folder
  from its merge commit byte for byte and pin the folder checksum
  `44100dcdadf1d84f28a8ae6bcb3de9a1baba38c2cc23d83ce151cb19c558a981`.
- speed-dev's `main` holds exactly that checksum. pushup-stats-service (PR
  #1647) holds the earlier #394 state (`fa740e74…1426`).
- The hooks in `.claude/settings.json` already carry the `command -v` guard
  and the `GRAPHIFY_OUT` prefix (request 2107); nothing changes there.

## Decisions

1. **Copy, do not re-derive.** The folder is copied from speed-dev `main`
   byte for byte. Re-doing the hardening here would produce a fourth variant
   and break the identity the ticket requires.
2. **oxfmt ignores the folder.** `nx format:write` (and lint-staged on every
   commit) rewrites Markdown: the current copy already differs from the
   siblings only through that (quotes in the front matter). `.oxfmtrc.json`
   gets `.claude/skills/graphify/**` in `ignorePatterns`, so the bytes stay
   upstream's.
3. **A test pins it.** `tools/ci/graphify-skill.test.mjs` (`npx nx test
   tools`) computes the folder checksum with the same recipe as speed-dev
   (`sha256sum` of each file, sorted by path, then of that list) and fails on
   a difference, checks `.graphify_version` against the pin in
   `docs/graphify.md`, that oxfmt ignores the folder, and that both hooks
   keep the guard and the `GRAPHIFY_OUT` prefix.
4. **Docs follow.** `docs/graphify.md` pins 0.9.123, drops the
   "hardening is not complete yet" paragraph, names speed-dev as the source
   of the folder and the checksum, the Graphify Cloud cut and the upgrade
   path (upgrade in one repo, copy to the others).
5. **pushup-stats-service** lags one PR behind; this ticket raises that as a
   follow-up to the manager instead of writing to that repo.

## Non-goals

- Changing the skill's content beyond speed-dev's copy.
- The `## graphify` section of `CLAUDE.md` (repo-specific text, unchanged).
- Syncing pushup-stats-service (follow-up).

## Acceptance

1. `.claude/skills/graphify/` hashes to
   `44100dcdadf1d84f28a8ae6bcb3de9a1baba38c2cc23d83ce151cb19c558a981`, the
   same as speed-dev `main`.
2. No step in the skill or its references puts a dynamic value into shell or
   Python source (checked by grep for the old placeholders and the fixed
   `GRAPHIFY_EOF` terminator; every heredoc uses `GRAPHIFY_EOF_NONCE`).
3. `docs/graphify.md` lists no places as "not yet hardened" and pins 0.9.123.
4. `npx nx format:write` leaves the folder unchanged.
5. `npx nx test tools` passes, including the new test.

## Open questions

None.
