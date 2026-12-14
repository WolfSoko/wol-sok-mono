/**
 * Runs the function predeploy of a Firebase config (its strict
 * `npm install`) on a copy of the built function, so a peer conflict fails
 * CI instead of the release's deploy (#3423).
 *
 * Usage: tsx --tsconfig tools/tsconfig.tools.json tools/deploy/check-function-install.ts <firebase-config>
 * Run from the workspace root, as the app's `check-function-install` target does.
 */
import { checkFunctionInstall } from './function-install-check';

const USAGE_EXIT_CODE = 2;

function main(): number {
  const [configFile] = process.argv.slice(2);
  if (!configFile) {
    console.error('Usage: check-function-install.ts <firebase-config>');
    return USAGE_EXIT_CODE;
  }
  const result = checkFunctionInstall(configFile, {
    workspace: process.cwd(),
    log: console.log,
  });
  if (!result.ok) {
    console.log(
      `::error::${result.config}: the predeploy of ${result.source} failed (${result.signal ? `killed by ${result.signal}` : `exit ${result.exitCode}`}) at: ${result.command}`
    );
    return result.exitCode;
  }
  console.log(`${configFile}: ${result.ran} predeploy command(s) passed.`);
  return 0;
}

try {
  process.exit(main());
} catch (error: unknown) {
  console.log(
    `::error::Function install check could not run: ${error instanceof Error ? error.message : String(error)}`
  );
  process.exit(1);
}
