/**
 * The value of the environment variable `key`, or exit code 1 when it is
 * missing or empty.
 *
 * @deprecated Not part of the SPA stack's job: it stays exported only for
 * existing consumers and will go in a future major version. Read the variable
 * in your CDK app instead.
 */
export function envOrDie(key: string): string {
  const value = process.env[key];
  if (!value) {
    console.error(`Environment variable ${key} is required`);
    process.exit(1);
  }
  return value;
}
