# Plan #3322: graphify skill, identical with speed-dev

1. **Test first** — `tools/ci/graphify-skill.test.mjs`: folder checksum,
   `.graphify_version` = pin in `docs/graphify.md`, oxfmt ignore, hooks.
   Fails on the current tree. Commit with step 2–4 (one commit, the test
   alone would be red on main).
2. **Copy the folder** from speed-dev `main` (checksum `44100dcd…a981`) over
   `.claude/skills/graphify/`.
3. **oxfmt ignore** — `.claude/skills/graphify/**` in `.oxfmtrc.json`
   `ignorePatterns`; check `npx nx format:write` leaves the folder alone.
4. **Docs** — `docs/graphify.md`: pin 0.9.123, source and checksum, upgrade
   path, drop the "not complete" paragraph.
   Commit: `fix(tools): vendor the hardened graphify skill 0.9.123 from speed-dev (#3322)`.
5. Checks: `npx nx test tools`, `npx nx format:check`, `npx nx affected -t lint`.
6. PR with spec, plan and code, `Closes #3322`; follow-up request for
   pushup-stats-service.
