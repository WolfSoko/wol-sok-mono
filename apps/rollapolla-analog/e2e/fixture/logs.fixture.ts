import { test as base, expect as expectBase } from '@playwright/test';

/**
 * Ezoic's consent window and ad script (index.html). Blocked in every spec:
 * they are third-party servers the tests must not depend on, and a consent
 * window would cover the page.
 */
export const AD_HOSTS =
  /^https:\/\/([a-z0-9-]+\.)*(gatekeeperconsent\.com|ezojs\.com|ezoic\.net|ezodn\.com)\//;

export const test = base.extend<{ logs: string[]; blockAds: void }>({
  blockAds: [
    async ({ page }, use) => {
      await page.route(AD_HOSTS, (route) => route.abort('blockedbyclient'));
      await use();
    },
    { auto: true },
  ],
  logs: async ({ page }, use) => {
    let logs: string[] = [];
    page.on('console', (msg) => logs.push(msg.text()));
    await use(logs);
    logs = [];
  },
});

export const expect = expectBase.extend({
  async toHaveConsoleMsg(logs: string[], expected: string) {
    const assertionName = 'toHaveConsoleMsg';
    let pass: boolean;
    let log: string | undefined;
    let matcherResult: { actual: unknown } = { actual: undefined };
    try {
      await expect(async () => {
        expect(logs).toContainEqual(expect.stringContaining(expected));
      }).toPass({ timeout: 240 * 60 * 1000 });
      pass = true;
      log = logs.find((log) => log.includes(expected));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      matcherResult = e.matcherResult as { actual: unknown };
      pass = false;
    }
    const message = pass
      ? () =>
          this.utils.matcherHint(assertionName, undefined, undefined, {
            isNot: this.isNot,
          }) +
          '\n\n' +
          `Log: ${log}\n` +
          `Expected: ${this.isNot ? 'not' : ''}${this.utils.printExpected(expected)}\n` +
          (matcherResult
            ? `Received: ${this.utils.printReceived(matcherResult.actual)}`
            : '')
      : () =>
          this.utils.matcherHint(assertionName, undefined, undefined, {
            isNot: this.isNot,
          }) +
          '\n\n' +
          `Expected: ${this.utils.printExpected(expected)}\n` +
          (matcherResult
            ? `Received: ${this.utils.printReceived(matcherResult.actual)}`
            : '');

    return {
      message,
      pass,
      name: assertionName,
      expected,
      actual: matcherResult?.actual,
    };
  },
});
