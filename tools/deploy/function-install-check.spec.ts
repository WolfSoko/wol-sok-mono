import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkFunctionInstall } from './function-install-check';

const CONFIG = 'firebase.test.json';
const SOURCE = 'dist/server';

let workspace: string;
let lines: string[];

/** Writes a Firebase config whose one function runs `predeploy`. */
function writeConfig(predeploy: string[]): void {
  writeFileSync(
    join(workspace, CONFIG),
    JSON.stringify({ functions: [{ source: SOURCE, predeploy }] })
  );
}

function check() {
  return checkFunctionInstall(CONFIG, {
    workspace,
    log: (line) => lines.push(line),
  });
}

/** What a command wrote into `file` of the workspace. */
function written(file: string): string {
  return readFileSync(join(workspace, file), 'utf8').trim();
}

beforeEach(() => {
  workspace = realpathSync(mkdtempSync(join(tmpdir(), 'function-install-')));
  lines = [];
  const source = join(workspace, SOURCE);
  mkdirSync(join(source, 'node_modules', '.nitro'), { recursive: true });
  mkdirSync(join(source, 'chunks'));
  writeFileSync(join(source, 'package.json'), '{"name":"server"}');
  writeFileSync(join(source, 'chunks', 'index.mjs'), '');
});

afterEach(() => {
  rmSync(workspace, { recursive: true, force: true });
});

describe('checkFunctionInstall', () => {
  it('runs each command from the workspace on a copy of the source without node_modules', () => {
    writeConfig([
      'echo "$RESOURCE_DIR" > resource-dir.txt',
      'echo "$PROJECT_DIR" > project-dir.txt',
      'pwd > cwd.txt',
      'test -f "$RESOURCE_DIR/package.json"',
      'test -f "$RESOURCE_DIR/chunks/index.mjs"',
      'test ! -e "$RESOURCE_DIR/node_modules"',
    ]);

    expect(check()).toEqual({ ok: true, ran: 6 });

    const copy = written('resource-dir.txt');
    expect(copy).not.toBe(join(workspace, SOURCE));
    expect(written('project-dir.txt')).toBe(workspace);
    expect(written('cwd.txt')).toBe(workspace);
    expect(existsSync(copy)).toBe(false);
  });

  it('leaves the source folder as the build wrote it', () => {
    writeConfig([
      'rm -rf $RESOURCE_DIR/node_modules',
      'touch "$RESOURCE_DIR/package-lock.json"',
      'mkdir "$RESOURCE_DIR/node_modules"',
    ]);

    expect(check()).toEqual({ ok: true, ran: 3 });

    const source = join(workspace, SOURCE);
    expect(readdirSync(source).sort()).toEqual([
      'chunks',
      'node_modules',
      'package.json',
    ]);
    expect(readdirSync(join(source, 'node_modules'))).toEqual(['.nitro']);
  });

  it('stops at the first failing command and reports it with its exit code', () => {
    writeConfig([
      'echo "$RESOURCE_DIR" > resource-dir.txt',
      'exit 3',
      'touch after.txt',
    ]);

    expect(check()).toEqual({
      ok: false,
      config: CONFIG,
      source: SOURCE,
      command: 'exit 3',
      exitCode: 3,
      signal: null,
    });
    expect(existsSync(join(workspace, 'after.txt'))).toBe(false);
    expect(existsSync(written('resource-dir.txt'))).toBe(false);
  });

  it('reports a command killed by a signal with that signal', () => {
    writeConfig(['echo "$RESOURCE_DIR" > resource-dir.txt', 'kill -TERM $$']);

    expect(check()).toEqual({
      ok: false,
      config: CONFIG,
      source: SOURCE,
      command: 'kill -TERM $$',
      exitCode: 143, // 128 + SIGTERM, as a shell reports it
      signal: 'SIGTERM',
    });
    expect(existsSync(written('resource-dir.txt'))).toBe(false);
  });

  it('logs each command before it runs', () => {
    writeConfig(['true']);

    check();

    expect(lines).toEqual([
      `${CONFIG}: copied ${SOURCE} without node_modules`,
      `${CONFIG}: $ true`,
    ]);
  });

  it('passes a config without function predeploys and runs nothing', () => {
    writeFileSync(join(workspace, CONFIG), JSON.stringify({ hosting: [] }));

    expect(check()).toEqual({ ok: true, ran: 0 });
  });

  it('refuses a source folder that was not built', () => {
    rmSync(join(workspace, SOURCE), { recursive: true });
    writeConfig(['true']);

    expect(() => check()).toThrow(/dist\/server.*build/);
  });
});
