// Runs a list of `gcloud` calls in order, as the signed-in account: a step is
// `{ run, exists? }`, and a step whose `exists` describe call succeeds is
// skipped, so a script of such steps can run again without change.
// `GCLOUD` names the gcloud binary where it is not on the PATH.

import { execFileSync } from 'node:child_process';

// On Windows `gcloud` is a `.cmd` file, which only runs through cmd.exe; the
// quotes keep a condition's `&&` and a display name's spaces one argument.
const ON_WINDOWS = process.platform === 'win32';

export function gcloud(args, { quiet = false } = {}) {
  const command = process.env['GCLOUD'] ?? 'gcloud';
  const quoted = ON_WINDOWS
    ? args.map((arg) => `"${arg.replaceAll('"', '""')}"`)
    : args;
  return execFileSync(ON_WINDOWS ? `"${command}"` : command, quoted, {
    stdio: quiet ? 'ignore' : 'inherit',
    shell: ON_WINDOWS,
  });
}

export function runSteps(steps, { dryRun = false } = {}) {
  for (const step of steps) {
    if (dryRun) {
      console.log(`gcloud ${step.run.join(' ')}`);
      continue;
    }
    if (step.exists && existsAlready(step.exists)) {
      console.log(`exists: ${step.exists.slice(0, 4).join(' ')}`);
      continue;
    }
    gcloud([...step.run, '--format=none']);
  }
}

function existsAlready(describe) {
  try {
    gcloud(describe, { quiet: true });
    return true;
  } catch {
    return false;
  }
}
