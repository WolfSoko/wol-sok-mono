// The vendored graphify skill (`.claude/skills/graphify/`) is a byte-for-byte
// copy of wolfsoko-org/speed-dev's, which pushup-stats-service copies too
// (#3322): one hardened skill for all three repos, so a fix lands once and is
// copied. This guard pins the folder's checksum, keeps oxfmt from rewriting
// it, and keeps the hooks' guard and GRAPHIFY_OUT prefix (request 2107).
// Every file it reads matches an input of `tools:test`, so in Nx's legacy
// affected mode a change to one makes `tools` affected and
// `nx affected -t test` runs this guard; it needs no CI step of its own
// (#3436).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, it } from 'node:test';
import {
  assertToolsTestReads,
  gitLsFiles,
  readJson,
  ROOT,
} from './workspace-projects.mjs';

const SKILL_DIR = join(ROOT, '.claude', 'skills', 'graphify');
// speed-dev commit ad29ab50472838332b3e2aed00fb82612959afb4 (merge of its
// #395). A new value comes from there, never from an edit here: change the
// skill in one repo, then copy it to the others.
const SKILL_CHECKSUM =
  '44100dcdadf1d84f28a8ae6bcb3de9a1baba38c2cc23d83ce151cb19c558a981';
const SKILL_IGNORE = '.claude/skills/graphify/**';
const DOCS_PATH = 'docs/graphify.md';
const DOCS = join(ROOT, DOCS_PATH);
const SETTINGS = '.claude/settings.json';
const OXFMT_CONFIG = '.oxfmtrc.json';
const PINNED_VERSION = /graphifyy==(\d[\w.]*)/g;
const HOOK_GUARD = 'command -v graphify >/dev/null 2>&1 && ';
const HOOK_OUT = 'GRAPHIFY_OUT="$CLAUDE_PROJECT_DIR/graphify-out" ';

/** The regular files below `dir`, skipping symlinks as `find -type f` does. */
function filesBelow(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesBelow(path);
    return entry.isFile() ? [path] : [];
  });
}

function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * The value of
 * `(cd <dir> && find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum)`,
 * the recipe the other two repos pin.
 */
function folderChecksum(dir) {
  const lines = filesBelow(dir)
    .map((path) => `./${relative(dir, path).split('\\').join('/')}`)
    .sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
    .map((name) => `${sha256(readFileSync(join(dir, name)))}  ${name}\n`);
  return sha256(lines.join(''));
}

function graphifyHookCommands() {
  const { hooks } = readJson(SETTINGS);
  return Object.values(hooks ?? {})
    .flat()
    .flatMap((matcher) => matcher.hooks ?? [])
    .map((hook) => hook.command ?? '')
    .filter((command) => command.includes('graphify'));
}

void describe('vendored graphify skill', () => {
  void it('is byte-identical with the copy in speed-dev', () => {
    assert.equal(folderChecksum(SKILL_DIR), SKILL_CHECKSUM);
  });

  void it('pins the version docs/graphify.md installs', () => {
    const version = readFileSync(
      join(SKILL_DIR, '.graphify_version'),
      'utf8'
    ).trim();
    const pinned = [...readFileSync(DOCS, 'utf8').matchAll(PINNED_VERSION)];
    assert.ok(pinned.length > 0, 'docs/graphify.md pins no version');
    for (const [, docsVersion] of pinned) assert.equal(docsVersion, version);
  });

  void it('is left alone by oxfmt', () => {
    assert.ok(readJson(OXFMT_CONFIG).ignorePatterns.includes(SKILL_IGNORE));
  });

  void it('keeps the guard and the GRAPHIFY_OUT prefix on every hook', () => {
    const commands = graphifyHookCommands();
    assert.ok(commands.length > 0, `no graphify hook in ${SETTINGS}`);
    for (const command of commands) {
      assert.ok(command.startsWith(HOOK_GUARD + HOOK_OUT), command);
      assert.ok(command.endsWith(' || true'), command);
    }
  });

  void it('is run by nx affected for a change to any file it reads', () => {
    assertToolsTestReads([
      ...gitLsFiles(SKILL_IGNORE),
      DOCS_PATH,
      SETTINGS,
      OXFMT_CONFIG,
    ]);
  });
});
