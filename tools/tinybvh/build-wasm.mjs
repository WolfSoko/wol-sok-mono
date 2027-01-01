/**
 * Compiles libs/features/bvh-lab/native/tinybvh.cpp with a pinned TinyBVH and
 * a pinned Emscripten into the committed tinybvh.wasm, and writes the hashes
 * of everything that went in to manifest.json.
 *
 *   node tools/tinybvh/build-wasm.mjs            build and write
 *   node tools/tinybvh/build-wasm.mjs --check    build and compare only
 *   EMSDK=<folder> ...                           use this emsdk, else a fresh
 *                                                one is installed (310 MB)
 *
 * Run by hand after a change to the wrapper: CI compiles no C++. It compares
 * the committed files with the manifest (manifest.spec.ts) and runs the module.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NATIVE = join(import.meta.dirname, '../../libs/features/bvh-lab/native');
const MANIFEST = join(NATIVE, 'manifest.json');
const SOURCE = 'tinybvh.cpp';
const OUTPUT = 'tinybvh.wasm';
const EMSDK_REPOSITORY = 'https://github.com/emscripten-core/emsdk';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function fetchHeaders(manifest, folder) {
  for (const [name, hash] of Object.entries(manifest.tinybvh.files)) {
    const url = `https://raw.githubusercontent.com/jbikker/tinybvh/${manifest.tinybvh.commit}/${name}`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`${url} answered ${response.status}`);
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (sha256(bytes) !== hash) {
      throw new Error(`${name} is not the file the manifest names`);
    }
    writeFileSync(join(folder, name), bytes);
  }
}

function installEmsdk(version, folder) {
  const target = join(folder, 'emsdk');
  const run = (command, args) =>
    execFileSync(command, args, { stdio: 'inherit', cwd: folder });
  run('git', [
    'clone',
    '--depth=1',
    `--branch=${version}`,
    EMSDK_REPOSITORY,
    target,
  ]);
  run(join(target, 'emsdk'), ['install', version]);
  run(join(target, 'emsdk'), ['activate', version]);
  return target;
}

function compile({ emscripten }, emsdk, folder) {
  const compiler = join(emsdk, 'upstream/emscripten/em++');
  const env = { ...process.env, EM_CONFIG: join(emsdk, '.emscripten') };
  const found = execFileSync(compiler, ['--version'], { env }).toString();
  if (!found.includes(` ${emscripten.version} `)) {
    throw new Error(`Emscripten ${emscripten.version} expected, got ${found}`);
  }
  // relative paths: TinyBVH puts __FILE__ into its error texts
  execFileSync(compiler, [...emscripten.flags, SOURCE, '-o', OUTPUT], {
    cwd: folder,
    env,
    stdio: 'inherit',
  });
  return readFileSync(join(folder, OUTPUT));
}

const check = process.argv.includes('--check');
const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
const folder = mkdtempSync(join(tmpdir(), 'tinybvh-'));
try {
  copyFileSync(join(NATIVE, SOURCE), join(folder, SOURCE));
  await fetchHeaders(manifest, folder);
  const emsdk =
    process.env.EMSDK && existsSync(process.env.EMSDK)
      ? process.env.EMSDK
      : installEmsdk(manifest.emscripten.version, folder);
  const wasm = compile(manifest, emsdk, folder);
  const built = sha256(wasm);
  if (check) {
    const committed = sha256(readFileSync(join(NATIVE, OUTPUT)));
    console.log(`built     ${built}\ncommitted ${committed}`);
    if (built !== committed) {
      throw new Error('The committed tinybvh.wasm is not this build.');
    }
    console.log('identical');
  } else {
    writeFileSync(join(NATIVE, OUTPUT), wasm);
    manifest.source.sha256 = sha256(readFileSync(join(NATIVE, SOURCE)));
    manifest.wasm = { sha256: built, bytes: wasm.length };
    writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`${OUTPUT}: ${wasm.length} bytes, ${built}`);
  }
} finally {
  rmSync(folder, { recursive: true, force: true });
}
