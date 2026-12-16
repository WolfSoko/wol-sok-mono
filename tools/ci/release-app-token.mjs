// The release app's installation token without its private key in GitHub
// (#3473): the key lives in Cloud KMS (`release-app` in `bacteria-wars`, import
// only, sign only), and the version job of release.yml signs the app's JWT
// there with a Google access token of `github-release`, which it gets by
// Workload Identity (tools/ci/google-deploy-identity.mjs). GitHub then swaps
// the JWT for an hour's token of this repo, with Contents write only.
//
//   node tools/ci/release-app-token.mjs   writes `token` to $GITHUB_OUTPUT
//
// Reads GOOGLE_ACCESS_TOKEN, RELEASE_APP_CLIENT_ID, RELEASE_APP_KEY_VERSION
// (the KMS key version's resource name) and GITHUB_REPOSITORY.
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';

const GITHUB_API = 'https://api.github.com';
const KMS_API = 'https://cloudkms.googleapis.com/v1';

/**
 * The app's JWT: `sign(digest)` returns the RS256 signature (base64) of the
 * SHA-256 digest of header and claims. Issued a minute back against clock
 * drift, valid for nine minutes (GitHub takes ten at most).
 */
export async function appJwt(clientId, sign, nowSeconds) {
  const part = (value) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
    iat: nowSeconds - 60,
    exp: nowSeconds + 540,
    iss: clientId,
  })}`;
  const digest = createHash('sha256').update(unsigned).digest('base64');
  const signature = Buffer.from(await sign(digest), 'base64');
  return `${unsigned}.${signature.toString('base64url')}`;
}

/** A signer that has Cloud KMS sign a SHA-256 digest with `keyVersion`. */
export function kmsSigner(keyVersion, accessToken) {
  return async (digest) => {
    const { signature } = await json(
      `${KMS_API}/${keyVersion}:asymmetricSign`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ digest: { sha256: digest } }),
      }
    );
    return signature;
  };
}

/** An installation token for `repository` (owner/name), Contents write only. */
export async function installationToken(jwt, repository) {
  const headers = { Authorization: `Bearer ${jwt}` };
  const { id } = await json(`${GITHUB_API}/repos/${repository}/installation`, {
    headers,
  });
  const { token } = await json(
    `${GITHUB_API}/app/installations/${id}/access_tokens`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        repositories: [repository.split('/')[1]],
        permissions: { contents: 'write' },
      }),
    }
  );
  return token;
}

async function json(url, init) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...init.headers,
    },
  });
  if (!response.ok) {
    throw new Error(
      `${init.method ?? 'GET'} ${url} failed: ${response.status} ${await response.text()}`
    );
  }
  return response.json();
}

function env(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

async function main() {
  const jwt = await appJwt(
    env('RELEASE_APP_CLIENT_ID'),
    kmsSigner(env('RELEASE_APP_KEY_VERSION'), env('GOOGLE_ACCESS_TOKEN')),
    Math.floor(Date.now() / 1000)
  );
  const token = await installationToken(jwt, env('GITHUB_REPOSITORY'));
  console.log(`::add-mask::${token}`);
  appendFileSync(env('GITHUB_OUTPUT'), `token=${token}\n`);
}

if (import.meta.filename === process.argv[1]) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
