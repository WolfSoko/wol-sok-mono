/**
 * @jest-environment node
 */
import { join } from 'node:path';
import { compile } from 'sass';

describe('legal-page.component.scss', () => {
  it('scopes every rule to <wolsok-legal-page>, since the component is not encapsulated', () => {
    const { css } = compile(join(__dirname, 'legal-page.component.scss'));

    const selectors = Array.from(css.matchAll(/([^{}]+)\{/g)).flatMap((match) =>
      match[1].split(',').map((part) => part.trim())
    );
    expect(selectors.length).toBeGreaterThan(1);
    for (const selector of selectors) {
      expect(selector).toMatch(/^wolsok-legal-page(\s|$)/);
    }
  });
});
