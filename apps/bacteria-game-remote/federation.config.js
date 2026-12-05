// Read by the native federation builder from disk, so no path aliases: the
// relative require is allowed for these files in .oxlintrc.json.
const {
  workspaceFederation,
} = require('../../tools/federation/workspace-federation');

module.exports = workspaceFederation({
  name: 'bacteria-game-remote',

  // Material's table and toolbar are used only by the admin area (`/admin`
  // in app.routes.ts, never exposed): pruned from the shared packages, their
  // imports would have nothing to load. Skipped, the admin chunk bundles
  // them. Tabs too, which the game's leaderboards use as well: skipped, the
  // remote bundles its own copy, which the shell, never sharing it, takes
  // along with the game. Only this app skips them, which leaves the shell's
  // import map as it is - the shell never loads `/admin`. (Keeping all of
  // Material's secondaries instead broke the shell's dev build, whose Sass
  // then could not resolve `@use '@angular/material'`.)
  skip: [
    '@angular/material/table',
    '@angular/material/tabs',
    '@angular/material/toolbar',
    // The game's texts (#3342), which only this app imports (its app config
    // and the exposed entry route), like the lib's other entries that
    // workspace-federation.js skips: skipped, each graph bundles them. Here
    // rather than there, which would redeploy every federated app.
    '@wolsok/feat-lazy-bac-game/texts',
  ],

  exposes: {
    // Paths are resolved from the workspace root, not the project root.
    './Routes':
      './apps/bacteria-game-remote/src/app/remote-entry/entry.routes.ts',
  },
});
