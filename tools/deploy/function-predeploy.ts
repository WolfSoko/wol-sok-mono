/**
 * Reads what the Firebase CLI runs before it deploys a function: the
 * `predeploy` commands of each `functions` entry of a `firebase.<app>.json`,
 * with the `source` folder the CLI hands them as `$RESOURCE_DIR` (#3423).
 */

/** The predeploy of one functions entry: its folder and its commands. */
export interface FunctionPredeploy {
  /** The function's folder, relative to the workspace root. */
  source: string;
  /** The commands, verbatim and in the order the Firebase CLI runs them. */
  commands: string[];
}

interface FunctionsEntry {
  source?: unknown;
  predeploy?: unknown;
}

/** The npm subcommands that install packages (with their short forms). */
const INSTALL_SUBCOMMANDS = new Set(['install', 'i', 'in', 'add', 'ci']);
/** npm options written apart from their value (`--prefix dir`, `-C dir`). */
const OPTIONS_WITH_VALUE = new Set(['--prefix', '-C', '--workspace', '-w']);

function commandsOf(predeploy: unknown): string[] {
  if (typeof predeploy === 'string') return [predeploy];
  if (Array.isArray(predeploy)) return predeploy.map(String);
  return [];
}

function entriesOf(config: unknown): FunctionsEntry[] {
  const functions = (config as { functions?: unknown } | null)?.functions;
  if (functions === undefined || functions === null) return [];
  return [functions].flat() as FunctionsEntry[];
}

/**
 * The predeploy of every functions entry in `config` (a parsed
 * `firebase.<app>.json`) that has one; `functions` may be one entry or a
 * list, as the Firebase CLI takes both.
 */
export function functionPredeploys(config: unknown): FunctionPredeploy[] {
  return entriesOf(config).flatMap((entry) => {
    const commands = commandsOf(entry.predeploy);
    if (commands.length === 0) return [];
    if (typeof entry.source !== 'string') {
      throw new Error(
        `A functions entry with a predeploy has no source: ${JSON.stringify(entry)}`
      );
    }
    return [{ source: entry.source, commands }];
  });
}

/** The subcommand of the `npm` call starting at `words[start]`: its first word that is no option. */
function npmSubcommand(words: string[], start: number): string | undefined {
  for (let index = start + 1; index < words.length; index++) {
    const word = words[index];
    if (!word.startsWith('-')) return word;
    if (OPTIONS_WITH_VALUE.has(word)) index++;
  }
  return undefined;
}

/**
 * Whether `command` installs packages with npm, wherever the `npm` call sits
 * in it (`cd dir && npm install`, `FOO=1 npm i`).
 */
export function runsNpmInstall(command: string): boolean {
  const words = command.split(/\s+|[;&|]+/).filter((word) => word !== '');
  return words.some(
    (word, index) =>
      word === 'npm' &&
      INSTALL_SUBCOMMANDS.has(npmSubcommand(words, index) ?? '')
  );
}
