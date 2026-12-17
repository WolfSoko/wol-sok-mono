// Weekly check of the CI/CD secrets that no keyless sign-in replaces (#3473):
// one authenticated request per service, nothing written. A secret is
// `valid` when its service takes it, `invalid` when the service refuses it
// or it is not set, and `unknown` when the service could not answer (an
// outage), which is no reason to rotate anything.
//
// Run by .github/workflows/secret-health.yml with the secrets in its env:
//   node tools/ci/secret-health.mjs <report.md>
// It writes the report of the failing secrets to <report.md>, prints one line
// per secret (name and state only, never a value or an answer body) and sets
// the outputs `invalid` and `unknown` (counts) where GITHUB_OUTPUT is set.
//
// CLAUDE_CODE_OAUTH_TOKEN is not checked: no documented read-only call takes
// it, and the Claude workflows use it on every pull request, so an expired
// token shows there.
import { appendFileSync, writeFileSync } from 'node:fs';

const SENTRY_ORG = 'wolsok';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
/** A service slower than this counts as not answering (`unknown`). */
const REQUEST_TIMEOUT_MS = 30_000;
const SPEC =
  'docs/specs/3473-clean-up-and-rotate-the-ci-cd-secrets-and-automate-their-rotation.md';

/** What a check makes of an HTTP status: refusals are `invalid`. */
function stateOf(status, refusals) {
  if (status >= 200 && status < 300) {
    return 'valid';
  }
  return refusals.includes(status) ? 'invalid' : 'unknown';
}

/** The releases list is what release.yml's Sentry steps need the token for. */
async function checkSentry(env, fetch) {
  const response = await fetch(
    `https://sentry.io/api/0/organizations/${SENTRY_ORG}/releases/?per_page=1`,
    {
      method: 'GET',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { Authorization: `Bearer ${env.SENTRY_AUTH_TOKEN}` },
    }
  );
  return stateOf(response.status, [401, 403]);
}

/** Google's codes for a refused client or token, as RFC 6749 names them. */
const GOOGLE_REFUSALS = [
  'invalid_grant',
  'invalid_client',
  'unauthorized_client',
];

/**
 * A refresh grant proves client id, client secret and refresh token at once.
 * Google's error answer holds only `error` and `error_description`, so its
 * `error` code is read for the report; a success answer holds an access
 * token and is never read.
 */
async function checkYouTube(env, fetch) {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.YOUTUBE_OAUTH_CLIENT_ID,
      client_secret: env.YOUTUBE_OAUTH_CLIENT_SECRET,
      refresh_token: env.YOUTUBE_OAUTH_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });
  if (response.ok) {
    return 'valid';
  }
  const code = await googleErrorCode(response);
  if (code) {
    return { state: 'invalid', reason: code };
  }
  return { state: 'unknown', reason: `HTTP ${response.status}` };
}

/** The `error` code of Google's answer, if it is one of the refusals. */
async function googleErrorCode(response) {
  try {
    const { error } = await response.json();
    return GOOGLE_REFUSALS.includes(error) ? error : undefined;
  } catch {
    return undefined;
  }
}

export const SECRET_CHECKS = [
  {
    name: 'sentry',
    secrets: ['SENTRY_AUTH_TOKEN'],
    check: checkSentry,
    manualStep:
      'Sentry → Settings → Developer Settings → Organization Tokens → Create New Token for `wolsok`; set it as the repository secret `SENTRY_AUTH_TOKEN`, then revoke the old token there.',
  },
  {
    name: 'youtube',
    secrets: [
      'YOUTUBE_OAUTH_CLIENT_ID',
      'YOUTUBE_OAUTH_CLIENT_SECRET',
      'YOUTUBE_OAUTH_REFRESH_TOKEN',
    ],
    check: checkYouTube,
    manualStep:
      '`invalid_grant`: the refresh token is revoked or expired; mint a new one as `tools/youtube/README.md` (step 4) says and set `YOUTUBE_OAUTH_REFRESH_TOKEN`. `invalid_client` or `unauthorized_client`: `YOUTUBE_OAUTH_CLIENT_ID` or `YOUTUBE_OAUTH_CLIENT_SECRET` does not match an enabled secret of the Desktop client in Google Auth Platform (project `bacteria-wars`); set the current ones (or add a new secret there), then mint a new refresh token with them; `unauthorized_client` means the token was minted for another client.',
  },
];

/** Checks every secret; a check that throws (network) counts as `unknown`. */
export async function checkSecrets(env, fetch = globalThis.fetch) {
  return Promise.all(
    SECRET_CHECKS.map(async ({ name, secrets, check }) => {
      if (secrets.some((secret) => !env[secret])) {
        return { name, state: 'invalid', reason: 'not set' };
      }
      try {
        const outcome = await check(env, fetch);
        return typeof outcome === 'string'
          ? { name, state: outcome }
          : { name, ...outcome };
      } catch {
        return { name, state: 'unknown', reason: 'no answer' };
      }
    })
  );
}

/** The issue body for the secrets the services refused. */
export function healthReport(results) {
  const lines = [
    'The weekly secret check found secrets their services no longer take.',
    `Rotate each as its step says (see \`${SPEC}\`).`,
    '',
  ];
  for (const result of results.filter((r) => r.state === 'invalid')) {
    const check = SECRET_CHECKS.find((c) => c.name === result.name);
    const why = result.reason ? ` (${result.reason})` : '';
    lines.push(
      `- **${check.secrets.map((s) => `\`${s}\``).join(', ')}**${why}: ${check.manualStep}`
    );
  }
  return `${lines.join('\n')}\n`;
}

async function main() {
  const [reportFile] = process.argv.slice(2);
  if (!reportFile) {
    throw new Error('usage: node tools/ci/secret-health.mjs <report.md>');
  }
  const results = await checkSecrets(process.env);
  for (const { name, state, reason } of results) {
    console.log(`${name}: ${state}${reason ? ` (${reason})` : ''}`);
  }
  writeFileSync(reportFile, healthReport(results));
  const count = (state) => results.filter((r) => r.state === state).length;
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `invalid=${count('invalid')}\nunknown=${count('unknown')}\n`
    );
  }
}

if (process.argv[1] === import.meta.filename) {
  await main();
}
