// Read by the native federation builder from disk, so no path aliases: the
// relative require is allowed for these files in .oxlintrc.json.
const {
  workspaceFederation,
} = require('../../tools/federation/workspace-federation');

module.exports = workspaceFederation({
  name: 'angular-examples',

  skip: [
    // Native Federation (4.7.1) resolves no entry point for vega-embed: its
    // package.json has no `main` or `module`, and its `exports` is the
    // shorthand `{ types, default }` without a "." key. So it builds no
    // shared bundle and writes no import map entry, while the import stays
    // external, and the tensorflow examples failed with "Unable to resolve
    // specifier 'vega-embed'" (#3387). Skipped, their lazy chunks bundle it.
    // Only this app imports it, so the skip stays here rather than in
    // workspace-federation.js, which would redeploy every federated app.
    'vega-embed',
    // @assemblyscript/loader 0.28 names its UMD file as `main` and offers
    // its ES module only under the `import` condition, so Native Federation
    // bundled the UMD file, which exports only `default`, and the WebAssembly
    // example's chunk failed to link ("does not provide an export named
    // 'instantiateStreaming'"), leaving /webassemblyTests blank (#3346).
    // Skipped, esbuild bundles the ES module into the example's chunk.
    '@assemblyscript/loader',
  ],
});
