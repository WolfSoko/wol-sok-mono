// How the engine benchmark (ADR 0014, gate 2) collects its ratios:
// in rounds of two processes, one per order in which the engines are loaded.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isSettled, pairedChange, processRatio } from './paired-verdict.mjs';

const ROUND = join(import.meta.dirname, 'engine-bench-round.mjs');
/**
 * A process takes well under a minute. An engine that never ends is cut off,
 * which ends the bench without a table: there is nothing to compare.
 */
const PROCESS_TIMEOUT_MS = 5 * 60_000;
/** A noisy worker gets this many rounds to settle every fixture. */
export const MAX_ROUNDS = 6;

/**
 * Plays one half of a round in a process of its own: `plan` as
 * `engine-bench-round.mjs` describes it. The result comes back in a file,
 * so nothing an engine prints gets into it.
 */
export function playInProcess(plan) {
  const folder = mkdtempSync(join(tmpdir(), 'engine-bench-round-'));
  const out = join(folder, 'result.json');
  try {
    execFileSync(
      process.execPath,
      [...process.execArgv, ROUND, JSON.stringify({ ...plan, out })],
      { stdio: ['ignore', 'ignore', 'inherit'], timeout: PROCESS_TIMEOUT_MS }
    );
    return JSON.parse(readFileSync(out, 'utf8'));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** The fixtures the engine in `file` cannot play, in one go or in steps. */
export function unplayable(file, fixtures) {
  return playInProcess({
    // Side by side with itself: a failure may be put down to either side.
    engines: { reference: file, current: file },
    currentFirst: false,
    heap: false,
    fixtures: fixtures.map((fixture) => ({ ...fixture, plays: 1 })),
  })
    .filter(({ results }) => !results.reference || !results.current)
    .map(({ name }) => name);
}

/**
 * Plays rounds until every fixture is settled, which takes three at least,
 * and `MAX_ROUNDS` at most. Whether to go on depends on the margin alone,
 * never on the change, or the bench would stop at a result it likes.
 */
export function measureInRounds(fixtures, playRound) {
  const measured = new Map(
    fixtures.map(({ name }) => [
      name,
      { name, ratios: [], plays: [], results: [], heap: null },
    ])
  );
  const isOpen = ({ name }) => {
    const { ratios } = measured.get(name);
    // A fixture an engine cannot play yields no ratios, now or later.
    return ratios.length > 0 && !isSettled(pairedChange(ratios));
  };
  let open = fixtures;
  let rounds = 0;
  while (open.length > 0 && rounds < MAX_ROUNDS) {
    for (const currentFirst of [false, true]) {
      const heap = rounds === 0 && !currentFirst;
      for (const part of playRound({ currentFirst, fixtures: open, heap })) {
        const entry = measured.get(part.name);
        if (part.plays.length > 0) {
          entry.ratios.push(processRatio(part.plays));
          entry.plays.push(...part.plays);
        }
        entry.results.push(part.results);
        entry.heap ??= part.heap;
      }
    }
    rounds += 1;
    open = open.filter(isOpen);
  }
  return { rounds, entries: [...measured.values()] };
}
