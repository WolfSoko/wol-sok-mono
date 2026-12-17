// Versions the published packages with the bumps `tools/ci/release-bumps.mjs`
// derived from the release range (#3421), in one Nx call: one
// `chore(release): publish` commit and one tag `<project>@<version>` per
// package, as `nx release version` makes them.
//
//   node tools/release/version-packages.mjs [--dry-run] <project>:<level> ...
//
// Nx takes a bump per package only from a version plan: a specifier on the
// command line applies to every package of the call, and each call commits
// and tags. So the bumps go into a plan file that Nx's `ReleaseClient` applies
// with version plans on, laid over `nx.json`, which stays as it is. The plan is never committed: it is removed again,
// and Nx keeps it out of the release commit (`deleteVersionPlans` is off).
import {
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { ReleaseClient } from 'nx/release';

export const PLAN_DIR = join('.nx', 'version-plans');
export const PLAN_FILE = 'release-range.md';
const LEVELS = new Set(['patch', 'minor', 'major']);

const ROOT = join(import.meta.dirname, '..', '..');

/**
 * @param {string[]} args `<project>:<level>` each
 * @returns {Record<string, string>} level by project
 */
export function parseBumps(args) {
  if (args.length === 0) throw new Error('no bump given');
  const bumps = {};
  for (const arg of args) {
    const match = arg.match(/^([^:\s]+):([^:\s]+)$/);
    if (!match) throw new Error(`expected <project>:<level>, got "${arg}"`);
    const [, project, level] = match;
    if (!LEVELS.has(level)) {
      throw new Error(`unknown level "${level}" for ${project}`);
    }
    if (Object.hasOwn(bumps, project)) {
      throw new Error(`${project} is bumped twice`);
    }
    bumps[project] = level;
  }
  return bumps;
}

/** The version plan Nx reads: a bump per project, and the message it wants. */
export function versionPlan(bumps) {
  return [
    '---',
    ...Object.entries(bumps).map(([project, level]) => `${project}: ${level}`),
    '---',
    '',
    'Bumps derived from the release range by tools/ci/release-bumps.mjs.',
    '',
  ].join('\n');
}

/**
 * Runs `work` with the plan in Nx's plan folder, and removes it afterwards.
 * Another plan there would be applied too, so it refuses one.
 */
async function withPlan(bumps, work) {
  const dir = join(ROOT, PLAN_DIR);
  const created = !existsSync(dir);
  if (!created && readdirSync(dir).length > 0) {
    throw new Error(`${PLAN_DIR} already holds a version plan`);
  }
  const removePlan = () =>
    rmSync(created ? dir : join(dir, PLAN_FILE), {
      recursive: true,
      force: true,
    });
  mkdirSync(dir, { recursive: true });
  // Nx calls `process.exit` on some errors, which skips the `finally`.
  process.once('exit', removePlan);
  try {
    writeFileSync(join(dir, PLAN_FILE), versionPlan(bumps));
    return await work();
  } finally {
    removePlan();
    process.removeListener('exit', removePlan);
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { 'dry-run': { type: 'boolean', default: false } },
  });
  const bumps = parseBumps(positionals);
  // Version plans take over as the source of each bump; `nx.json`'s
  // `conventionalCommits` stays on, which keeps the current version read from
  // the package's last tag, as before (switching it off drops that resolver).
  const client = new ReleaseClient({ versionPlans: true });
  const { projectsVersionData } = await withPlan(bumps, () =>
    client.releaseVersion({
      projects: Object.keys(bumps),
      dryRun: values['dry-run'],
    })
  );
  for (const project of Object.keys(bumps)) {
    const { newVersion } = projectsVersionData[project] ?? {};
    if (!newVersion) throw new Error(`Nx gave ${project} no new version`);
    console.log(`${project} ${newVersion}`);
  }
}

if (import.meta.filename === process.argv[1]) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
