// How the engine benchmark (ADR 0014, gate 2) collects its pairs: in
// rounds of two processes, one per order in which the engines are loaded.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isSettled, pairedChange, ratiosOf } from './paired-verdict.mjs';

const ROUND = join(import.meta.dirname, 'engine-bench-round.mjs');
/**
 * Two processes can agree within themselves and still both be off, which
 * the margin does not see; four show it as scatter between their pairs.
 */
export const MIN_ROUNDS = 2;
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
      { stdio: ['ignore', 'ignore', 'inherit'] }
    );
    return JSON.parse(readFileSync(out, 'utf8'));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/**
 * Plays rounds until every fixture is settled, `MIN_ROUNDS` at least and
 * `MAX_ROUNDS` at most. Whether to go on depends on the margin alone, never
 * on the change, or the bench would stop at a result it likes.
 */
export function measureInRounds(fixtures, playRound) {
  const measured = new Map(
    fixtures.map(({ name }) => [
      name,
      { name, pairs: [], results: [], heap: null },
    ])
  );
  const isOpen = ({ name }, rounds) => {
    const { pairs } = measured.get(name);
    // A fixture an engine cannot play yields no pairs, now or later.
    return (
      pairs.length > 0 &&
      (rounds < MIN_ROUNDS || !isSettled(pairedChange(ratiosOf(pairs))))
    );
  };
  let open = fixtures;
  let rounds = 0;
  while (open.length > 0 && rounds < MAX_ROUNDS) {
    for (const currentFirst of [false, true]) {
      const heap = rounds === 0 && !currentFirst;
      for (const part of playRound({ currentFirst, fixtures: open, heap })) {
        const entry = measured.get(part.name);
        entry.pairs.push(...part.pairs);
        entry.results.push(part.results);
        entry.heap ??= part.heap;
      }
    }
    rounds += 1;
    open = open.filter((fixture) => isOpen(fixture, rounds));
  }
  return { rounds, entries: [...measured.values()] };
}
