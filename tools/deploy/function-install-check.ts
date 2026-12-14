/**
 * Runs a Firebase config's function `predeploy` commands the way the
 * Firebase CLI does, on a copy of each function's built folder (#3423), so
 * CI meets the deploy's strict `npm install` (a peer conflict's `ERESOLVE`)
 * on the pull request instead of in the release's deploy leg.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { constants, tmpdir } from 'node:os';
import { join } from 'node:path';
import { functionPredeploys } from './function-predeploy';

/** What `checkFunctionInstall` needs from its surroundings. */
export interface CheckOptions {
  /** The workspace root: where the config, the sources and the commands live. */
  workspace: string;
  log: (line: string) => void;
}

export type CheckResult =
  | { ok: true; ran: number }
  | {
      ok: false;
      config: string;
      source: string;
      command: string;
      /** The command's exit code; 128 + the signal's number when one killed it. */
      exitCode: number;
      /** The signal that killed the command, if one did. */
      signal: NodeJS.Signals | null;
    };

/** How a command ended. */
interface Ending {
  exitCode: number;
  signal: NodeJS.Signals | null;
}

/** A shell reports a command killed by a signal with 128 + its number. */
const SIGNAL_EXIT_BASE = 128;

/**
 * A fresh copy of `source`, without the `node_modules` the build left there:
 * Nitro traces one with `.nitro` symlinks, over which npm 11's install fails
 * with an unrelated error. The predeploy removes it before it installs too.
 */
function copyWithoutNodeModules(source: string): string {
  const copy = mkdtempSync(join(tmpdir(), 'function-install-'));
  const nodeModules = join(source, 'node_modules');
  cpSync(source, copy, {
    recursive: true,
    filter: (path) => path !== nodeModules,
  });
  return copy;
}

/** Runs `command` through the shell, as the Firebase CLI runs a predeploy. */
function run(command: string, resourceDir: string, workspace: string): Ending {
  const result = spawnSync('sh', ['-c', command], {
    cwd: workspace,
    env: { ...process.env, RESOURCE_DIR: resourceDir, PROJECT_DIR: workspace },
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  const { signal } = result;
  if (signal === null) return { exitCode: result.status ?? 0, signal };
  return { exitCode: SIGNAL_EXIT_BASE + constants.signals[signal], signal };
}

/**
 * Runs every function predeploy of `configFile` (relative to the workspace)
 * on a copy of its `source`, which is removed afterwards. Stops at the first
 * failing command. The commands inherit this process's environment, which
 * inside `nx` carries the root `.npmrc` as `npm_config_*`, as on a deploy.
 */
export function checkFunctionInstall(
  configFile: string,
  { workspace, log }: CheckOptions
): CheckResult {
  const config: unknown = JSON.parse(
    readFileSync(join(workspace, configFile), 'utf8')
  );
  let ran = 0;
  for (const { source, commands } of functionPredeploys(config)) {
    const built = join(workspace, source);
    if (!existsSync(built)) {
      throw new Error(
        `${configFile}: ${source} does not exist; build the app first.`
      );
    }
    const copy = copyWithoutNodeModules(built);
    try {
      log(`${configFile}: copied ${source} without node_modules`);
      for (const command of commands) {
        log(`${configFile}: $ ${command}`);
        const { exitCode, signal } = run(command, copy, workspace);
        if (exitCode !== 0) {
          return {
            ok: false,
            config: configFile,
            source,
            command,
            exitCode,
            signal,
          };
        }
        ran++;
      }
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  }
  return { ok: true, ran };
}
