# Plan [#3378](https://github.com/WolfSoko/wol-sok-mono/issues/3378): remove the unused mermaid dependency

Spec: `docs/specs/3378-remove-the-unused-mermaid-dependency-only-consumer-of-dompurify.md`.

1. **Spec and plan docs** (this file and the spec). Commit
   `docs(deps): spec and plan for removing mermaid (#3378)`.
2. **Remove mermaid**: `npm uninstall mermaid` at the root, which updates
   `package.json` and `package-lock.json`. Test: `grep` both files for
   `mermaid` and `dompurify` (expect nothing); a node one-off compares the
   lockfile's `packages` before and after and fails if a remaining entry
   changed its version. Commit `chore(deps): remove the unused mermaid
   dependency (#3378)`.
3. **Checks**: `npm ci` on the branch; `npx nx format:check`;
   `npx nx run-many -t lint,test,build` for `tools`, `pacetrainer`,
   `rollapolla-analog` and `angular-examples` locally (the Analog apps run
   Analog 3's platform plugin, the shell is the largest bundle); the full
   affected run happens in CI.
4. **PR** to `main` with `Closes #3378`, review by a fresh subagent, the
   acceptance results in the description.
