/**
 * Recognises a shell command that installs packages with npm, for the guard
 * that keeps every such function predeploy checked in CI (#3423). Kept apart
 * from the check's own files, which are inputs of the apps' check targets.
 */

/** The npm subcommands that install packages (with their short forms). */
const INSTALL_SUBCOMMANDS = new Set(['install', 'i', 'in', 'add', 'ci']);
/** npm options written apart from their value (`--prefix dir`, `-C dir`). */
const OPTIONS_WITH_VALUE = new Set(['--prefix', '-C', '--workspace', '-w']);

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
