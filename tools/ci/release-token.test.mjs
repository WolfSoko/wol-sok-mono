// Keeps the release push on the release app's short-lived token (#3473): no
// workflow reads a personal access token or the app's private key, the key
// signs only in Cloud KMS, and the version job's checkout, whose credentials
// push the release commit, takes the app's token.
import assert from 'node:assert/strict';
import {
  constants,
  createVerify,
  generateKeyPairSync,
  privateEncrypt,
} from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import {
  RELEASE_KEY_VERSION,
  RELEASE_SERVICE_ACCOUNT,
} from './google-deploy-identity.mjs';
import { appJwt } from './release-app-token.mjs';

/** The DER prefix of a SHA-256 DigestInfo (RFC 8017, section 9.2). */
const SHA256_DIGEST_INFO = Buffer.from(
  '3031300d060960864801650304020105000420',
  'hex'
);
const ROOT = join(dirname(import.meta.filename), '../..');
const WORKFLOWS = join(ROOT, '.github/workflows');
const release = readFileSync(join(WORKFLOWS, 'release.yml'), 'utf8');
const versionJob = release.slice(
  release.indexOf('  version:'),
  release.indexOf('\n  release:')
);

void describe('the release token', () => {
  void it('is no personal access token or stored app key in any workflow', () => {
    for (const file of readdirSync(WORKFLOWS)) {
      const text = readFileSync(join(WORKFLOWS, file), 'utf8');
      assert.ok(!text.includes('PAT_TOKEN'), `${file} reads PAT_TOKEN`);
      assert.ok(
        !text.includes('RELEASE_APP_PRIVATE_KEY'),
        `${file} reads the app's key`
      );
    }
  });

  void it('is signed in KMS by the release identity of the version job', () => {
    assert.match(versionJob, /id-token: write/);
    assert.ok(
      versionJob.includes(`service_account: ${RELEASE_SERVICE_ACCOUNT}`)
    );
    assert.ok(
      versionJob.includes(`RELEASE_APP_KEY_VERSION: ${RELEASE_KEY_VERSION}`)
    );
    assert.match(
      versionJob,
      /node \.release-token\/tools\/ci\/release-app-token\.mjs/
    );
    assert.match(
      versionJob,
      /token: \$\{\{ steps\.app-token\.outputs\.token \}\}/
    );
    assert.match(
      versionJob,
      /-X DELETE [^\n]*\n\s*https:\/\/api\.github\.com\/installation\/token/
    );
  });

  void it('builds a JWT that the app key verifies', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
    });
    // As KMS does: RSASSA-PKCS1-v1_5 over the SHA-256 DigestInfo of the digest.
    const kmsLike = async (digest) =>
      privateEncrypt(
        { key: privateKey, padding: constants.RSA_PKCS1_PADDING },
        Buffer.concat([SHA256_DIGEST_INFO, Buffer.from(digest, 'base64')])
      ).toString('base64');
    const [header, claims, signature] = (
      await appJwt('Iv23-client', kmsLike, 1_000_000)
    ).split('.');
    assert.ok(
      createVerify('RSA-SHA256')
        .update(`${header}.${claims}`)
        .verify(publicKey, Buffer.from(signature, 'base64url'))
    );
    assert.deepEqual(JSON.parse(Buffer.from(header, 'base64url').toString()), {
      alg: 'RS256',
      typ: 'JWT',
    });
    assert.deepEqual(JSON.parse(Buffer.from(claims, 'base64url').toString()), {
      iat: 999_940,
      exp: 1_000_540,
      iss: 'Iv23-client',
    });
  });
});
