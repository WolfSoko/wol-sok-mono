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
      expect(selector).toMatch(/^wolsok-legal-page\.wolsok-legal-page(\s|$)/);
    }
  });

  it('wins over global element rules of an app such as `main h2`', () => {
    const { css } = compile(join(__dirname, 'legal-page.component.scss'));

    expect(css).toContain('wolsok-legal-page.wolsok-legal-page h2');
  });

  it('falls back to neutral defaults for every token', () => {
    const { css } = compile(join(__dirname, 'legal-page.component.scss'));

    for (const fallback of [
      'var(--legal-page-color, inherit)',
      'var(--legal-page-text-color, inherit)',
      'var(--legal-page-link-color, LinkText)',
      'var(--legal-page-padding, 2rem 1rem 3rem)',
      'var(--legal-page-margin-inline, auto)',
      'var(--legal-page-heading-font-family, inherit)',
      'var(--legal-page-h1-size, 2rem)',
      'var(--legal-page-h2-size, 1.25rem)',
    ]) {
      expect(css.replace(/\s+/g, ' ')).toContain(fallback);
    }
  });
});
