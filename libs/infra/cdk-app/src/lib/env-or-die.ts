/**
 * The value of the environment variable `key`; a CDK app without it cannot
 * synthesize, so a missing or empty one ends the process with exit code 1.
 */
export function envOrDie(key: string): string {
  const value = process.env[key];
  if (!value) {
    console.error(`Environment variable ${key} is required`);
    process.exit(1);
  }
  return value;
}
