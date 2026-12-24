// Temporary (#3509): raw slice times of two equal engines in lockstep, to
// choose the engine benchmark's estimator from CI's noise. Goes before the
// merge.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const HERE = import.meta.dirname;
const TICKS = 5;
const REPS = { 'golden-cpu': 12, 'golden-gpu-int': 5, 'heavy-cpu': 5 };
const PROCESSES = Number(process.env.DIAG_PROCESSES ?? 8);

async function child([a, b, swap]) {
  const { fixtures } = JSON.parse(
    readFileSync(join(HERE, 'engine-bench.json'), 'utf8')
  );
  const engines = [];
  for (const file of swap === '1' ? [b, a] : [a, b]) {
    engines.push(await import(pathToFileURL(file).href));
  }
  if (swap === '1') {
    engines.reverse();
  }
  const out = {};
  for (const fixture of fixtures) {
    const raw = readFileSync(join(HERE, '../..', fixture.file), 'utf8');
    const runs = () =>
      engines.map((engine) => {
        const replay = engine.parseReplay(JSON.parse(raw));
        const gpu = fixture.gpuInt
          ? { version: engine.GPU_INT_REPLAY_VERSION, simulation: 'gpu-int' }
          : {};
        return engine.replayRun({
          ...replay,
          header: {
            ...replay.header,
            balanceVersion: engine.BALANCE_VERSION,
            ...gpu,
          },
        });
      });
    const reps = [];
    for (let rep = -1; rep < REPS[fixture.name]; rep++) {
      const pair = runs();
      const wall = [[], []];
      const cpu = [[], []];
      for (let slice = 0, going = true; going; slice++) {
        going = false;
        const first = (slice + rep + 1) % 2;
        for (const side of [first, 1 - first]) {
          const c = process.threadCpuUsage();
          const start = performance.now();
          const played = pair[side].advance(TICKS);
          const ms = performance.now() - start;
          const used = process.threadCpuUsage(c);
          if (played > 0) {
            going = true;
            wall[side].push(Math.round(ms * 1000));
            cpu[side].push(used.user + used.system);
          }
        }
      }
      pair.forEach((run) => run.dispose());
      if (rep >= 0) {
        reps.push({ wall, cpu });
      }
    }
    out[fixture.name] = reps;
  }
  process.stdout.write(JSON.stringify(out));
}

function parent() {
  const folder = mkdtempSync(join(tmpdir(), 'lockstep-'));
  const files = ['a.mjs', 'b.mjs'].map((name) => join(folder, name));
  files.forEach((file) =>
    copyFileSync(join(HERE, 'engine-reference.txt'), file)
  );
  const started = performance.now();
  for (let i = 0; i < PROCESSES; i++) {
    const json = execFileSync(
      process.execPath,
      [import.meta.filename, 'child', ...files, String(i % 2)],
      { maxBuffer: 1 << 28 }
    );
    const packed = gzipSync(json).toString('base64');
    for (let at = 0, part = 0; at < packed.length; at += 4000, part++) {
      console.log(`DIAG ${i} ${part} ${packed.slice(at, at + 4000)}`);
    }
  }
  console.log(
    `DIAG took ${((performance.now() - started) / 1000).toFixed(0)} s`
  );
}

if (process.argv[2] === 'child') {
  await child(process.argv.slice(3));
} else {
  parent();
}
