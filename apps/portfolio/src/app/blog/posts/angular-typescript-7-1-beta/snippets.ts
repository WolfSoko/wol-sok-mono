/**
 * The code the TypeScript 7.1 beta article quotes, kept out of its templates,
 * where every brace would need escaping.
 */
export const TYPESCRIPT_7_SNIPPETS = {
  probe: `$ node -e "console.log(Object.keys(require('typescript')))"
[ 'version', 'versionMajorMinor' ]       # 7.1.0-beta

$ npx ngc -p libs/utils/i18n/tsconfig.lib.json
TypeError: ts2.parseCommandLine is not a function`,
  hybrid: `// package.json
"devDependencies": {
  // the 6.0 JavaScript API, for Angular, Nx and ts-jest
  "typescript": "npm:@typescript/typescript6@6.0.2",
  // the native compiler, for type checks only
  "typescript7": "npm:typescript@7.1.0-beta"
}`,
  typecheck: `# what the Nx target runs for every project
node node_modules/typescript7/bin/tsc -p <project>/tsconfig.spec.json --noEmit`,
  crossOrigin: `// TypeScript 6.0: crossOrigin: string | null
// TypeScript 7.1: crossOrigin: 'anonymous' | 'use-credentials' | null
img.crossOrigin = '';          // error TS2322
img.crossOrigin = 'anonymous'; // the same thing, spelled out`,
};
