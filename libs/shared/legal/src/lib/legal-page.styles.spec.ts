/**
 * @jest-environment node
 */
import { join } from 'node:path';
import { compile } from 'sass';

const css = compile(join(__dirname, 'legal-page.component.scss')).css;

describe('legal-page.component.scss', () => {
  it('scopes every rule to <wolsok-legal-page> and its own class, since the component is not encapsulated', () => {
    const selectors = Array.from(css.matchAll(/([^{}]+)\{/g)).flatMap((match) =>
      match[1].split(',').map((part) => part.trim())
    );
    expect(selectors.length).toBeGreaterThan(1);
    for (const selector of selectors) {
      expect(selector).toMatch(/^wolsok-legal-page\.wolsok-legal-page(\s|$)/);
    }
  });

  it('keeps the look of a page that sets none of the new tokens: column, body text, spacing and the gap between the articles', () => {
    const flat = css.replace(/\s+/g, ' ');
    for (const declaration of [
      'max-width: var(--legal-page-max-width, 70ch)',
      'line-height: var(--legal-page-line-height, 1.65)',
      'font: var(--legal-page-font, inherit)',
      'margin-block: var(--legal-page-block-margin, 1em)',
      'margin-block: var(--legal-page-owner-margin, var(--legal-page-block-margin, 1em))',
      'padding-inline-start: var(--legal-page-list-indent, 40px)',
      'color: var(--legal-page-h2-color, inherit)',
      'margin-top: var(--legal-page-article-gap, 3rem)',
      'padding-top: var(--legal-page-article-divider-space, 0)',
      'border-top: var(--legal-page-article-divider, none)',
    ]) {
      expect(flat).toContain(declaration);
    }
  });
});
