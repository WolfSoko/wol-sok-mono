// The weekly check of the CI/CD secrets that no keyless sign-in can replace
// (#3473): each one makes one authenticated request, nothing is written, and
// no value or answer body reaches the report.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';

import { parse } from 'yaml';

import { SECRET_CHECKS, checkSecrets, healthReport } from './secret-health.mjs';

const ROOT = join(dirname(import.meta.filename), '../..');

/**
 * A fetch answering each request as `answerFor(url)` says (a status, an
 * Error to throw, or `{ status, body }`) and recording the calls. A success
 * carries a token, as Google's does, so a test sees one that leaks.
 */
function fakeFetch(answerFor) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const answer = answerFor(String(url));
    if (answer instanceof Error) {
      throw answer;
    }
    const { status, body } =
      typeof answer === 'number' ? { status: answer } : answer;
    const payload =
      body ?? (status < 300 ? { access_token: 'secret-answer' } : {});
    return new Response(JSON.stringify(payload), { status });
  };
  return { fetch, calls };
}

const GOOGLE_REFUSED = {
  status: 400,
  body: { error: 'invalid_grant', error_description: 'secret-answer' },
};

const SENTRY_HOST = 'sentry.io';
const GOOGLE_HOST = 'oauth2.googleapis.com';

/** The host a request went to, compared whole (never as a substring). */
function hostOf(url) {
  return new URL(url).hostname;
}

const ENV = {
  SENTRY_AUTH_TOKEN: 'sentry-value',
  YOUTUBE_OAUTH_CLIENT_ID: 'client-id-value',
  YOUTUBE_OAUTH_CLIENT_SECRET: 'client-secret-value',
  YOUTUBE_OAUTH_REFRESH_TOKEN: 'refresh-value',
};

const ALL_VALUES = Object.values(ENV);

function byName(results) {
  return Object.fromEntries(results.map((r) => [r.name, r.state]));
}

void describe('checkSecrets', () => {
  void it('finds every secret valid when its service accepts it', async () => {
    const { fetch } = fakeFetch(() => 200);
    assert.deepEqual(byName(await checkSecrets(ENV, fetch)), {
      sentry: 'valid',
      youtube: 'valid',
    });
  });

  void it('reads a refused token as invalid', async () => {
    const { fetch } = fakeFetch((url) =>
      hostOf(url) === SENTRY_HOST ? 401 : GOOGLE_REFUSED
    );
    assert.deepEqual(byName(await checkSecrets(ENV, fetch)), {
      sentry: 'invalid',
      youtube: 'invalid',
    });
  });

  void it("names Google's refusal code, and nothing else of its answer", async () => {
    const { fetch } = fakeFetch(() => ({
      status: 401,
      body: { error: 'invalid_client', error_description: 'secret-answer' },
    }));
    const youtube = (await checkSecrets(ENV, fetch)).find(
      (r) => r.name === 'youtube'
    );
    assert.deepEqual(youtube, {
      name: 'youtube',
      state: 'invalid',
      reason: 'invalid_client',
    });
  });

  void it('reads a Google 400 that is no refusal as unknown, not as a reason to rotate', async () => {
    for (const body of [
      { error: 'invalid_request', error_description: 'secret-answer' },
      {},
    ]) {
      const { fetch } = fakeFetch(() => ({ status: 400, body }));
      const youtube = (await checkSecrets(ENV, fetch)).find(
        (r) => r.name === 'youtube'
      );
      assert.deepEqual(youtube, {
        name: 'youtube',
        state: 'unknown',
        reason: 'HTTP 400',
      });
    }
  });

  void it('reads a missing secret as invalid without asking the service', async () => {
    const { fetch, calls } = fakeFetch(() => 200);
    const results = await checkSecrets(
      { ...ENV, YOUTUBE_OAUTH_REFRESH_TOKEN: '' },
      fetch
    );
    assert.equal(byName(results).youtube, 'invalid');
    assert.ok(calls.every((call) => hostOf(call.url) !== GOOGLE_HOST));
  });

  void it('reads an outage or a network error as unknown, not invalid', async () => {
    const { fetch } = fakeFetch((url) =>
      hostOf(url) === SENTRY_HOST ? 503 : new Error('socket hang up')
    );
    assert.deepEqual(byName(await checkSecrets(ENV, fetch)), {
      sentry: 'unknown',
      youtube: 'unknown',
    });
  });

  void it('sends each secret only to its own service, never in a URL', async () => {
    const { fetch, calls } = fakeFetch(() => 200);
    await checkSecrets(ENV, fetch);
    for (const call of calls) {
      for (const value of ALL_VALUES) {
        assert.ok(!call.url.includes(value), `${call.url} carries a secret`);
      }
    }
    const sentry = calls.find((call) => hostOf(call.url) === SENTRY_HOST);
    assert.equal(sentry.init.headers.Authorization, 'Bearer sentry-value');
    assert.equal(sentry.init.method ?? 'GET', 'GET');
    assert.ok(calls.every((call) => call.init.signal instanceof AbortSignal));
    const google = calls.find((call) => hostOf(call.url) === GOOGLE_HOST);
    assert.ok(!JSON.stringify(google.init).includes('sentry-value'));
  });
});

void describe('healthReport', () => {
  void it('names each failing secret with its manual step, and no value or answer', async () => {
    const { fetch } = fakeFetch((url) =>
      hostOf(url) === SENTRY_HOST ? 401 : GOOGLE_REFUSED
    );
    const report = healthReport(await checkSecrets(ENV, fetch));
    assert.match(report, /SENTRY_AUTH_TOKEN/);
    assert.match(report, /YOUTUBE_OAUTH_REFRESH_TOKEN/);
    assert.match(report, /invalid_grant/);
    for (const check of SECRET_CHECKS) {
      assert.ok(report.includes(check.manualStep));
    }
    for (const value of [...ALL_VALUES, 'secret-answer']) {
      assert.ok(!report.includes(value), 'the report carries a value');
    }
  });
});

void describe('secret-health.yml', () => {
  const workflow = parse(
    readFileSync(join(ROOT, '.github/workflows/secret-health.yml'), 'utf8')
  );
  const job = workflow.jobs.check;

  void it('runs weekly and on dispatch, never on a pull request', () => {
    assert.ok(workflow.on.schedule?.length > 0);
    assert.ok('workflow_dispatch' in workflow.on);
    assert.ok(!('pull_request' in workflow.on));
    assert.ok(!('pull_request_target' in workflow.on));
  });

  void it('gives the secrets only to the step that checks them', () => {
    const names = SECRET_CHECKS.flatMap((check) => check.secrets);
    const text = (value) => JSON.stringify(value ?? {});
    assert.ok(!names.some((name) => text(workflow.env).includes(name)));
    assert.ok(!names.some((name) => text(job.env).includes(name)));
    const holders = job.steps.filter((step) =>
      names.some((name) => text(step.env).includes(`secrets.${name}`))
    );
    assert.equal(holders.length, 1);
    assert.match(holders[0].run, /tools\/ci\/secret-health\.mjs/);
    for (const name of names) {
      assert.equal(holders[0].env[name], `\${{ secrets.${name} }}`);
    }
  });

  void it('closes the issue only when no service went unanswered', () => {
    const issueStep = job.steps.find((step) =>
      String(step.run).includes('gh issue close')
    );
    assert.equal(issueStep.env.UNKNOWN, '${{ steps.check.outputs.unknown }}');
    assert.match(
      issueStep.run,
      /if \[ -n "\$open" \] && \[ "\$UNKNOWN" -eq 0 \]; then\s+gh issue close/
    );
  });

  void it('keeps no token in the checkout while the secrets are set', () => {
    const checkout = job.steps.find((step) =>
      String(step.uses).startsWith('actions/checkout@')
    );
    assert.equal(checkout.with['persist-credentials'], false);
  });

  void it('may only read the repo and write issues', () => {
    assert.deepEqual(workflow.permissions, {});
    assert.deepEqual(job.permissions, { contents: 'read', issues: 'write' });
  });
});
