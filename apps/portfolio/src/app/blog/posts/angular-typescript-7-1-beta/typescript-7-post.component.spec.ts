import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { appRoutes } from '../../../app.routes';
import { I18nService } from '../../../i18n/i18n.service';
import { TYPESCRIPT_7_FIGURES } from './figures';

const PATH = '/blog/angular-typescript-7-1-beta';
const PUBLIC = join(__dirname, '../../../../../public');
const REPORT =
  'https://github.com/WolfSoko/wol-sok-mono/blob/main/docs/reports/3457-typescript-7-1-beta.md';

describe('Typescript7PostComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter(appRoutes)] });
  });

  afterEach(() => localStorage.clear());

  async function open(): Promise<{
    harness: RouterTestingHarness;
    root: HTMLElement;
  }> {
    const harness = await RouterTestingHarness.create(PATH);
    return { harness, root: harness.routeNativeElement as HTMLElement };
  }

  it('shows the article in English with its frame', async () => {
    const { root } = await open();
    expect(root.querySelector('h1')?.textContent).toContain('TypeScript 7.1');
    expect(root.querySelector('wolsok-typescript-7-en')).not.toBeNull();
    expect(root.textContent).toContain('One line explains every failure');
    expect(root.querySelector('a[href="/blog"]')).not.toBeNull();
  });

  it('switches the text and the chart to German', async () => {
    const { harness, root } = await open();
    TestBed.inject(I18nService).setLanguage('de');
    harness.detectChanges();
    expect(root.querySelector('wolsok-typescript-7-en')).toBeNull();
    expect(root.textContent).toContain('Eine Zeile erklärt jeden Fehler');
    expect(root.querySelector('img')?.getAttribute('src')).toBe(
      TYPESCRIPT_7_FIGURES.times.src.de
    );
  });

  it('quotes the code with its braces intact', async () => {
    const { root } = await open();
    const code = [...root.querySelectorAll('pre code')].map(
      (block) => block.textContent ?? ''
    );
    expect(code.some((block) => block.includes('"devDependencies": {'))).toBe(
      true
    );
  });

  it('gives the chart a file, its size and texts in both languages', () => {
    for (const figure of Object.values(TYPESCRIPT_7_FIGURES)) {
      for (const text of [figure.src, figure.alt, figure.caption]) {
        expect(text.en.trim()).not.toBe('');
        expect(text.de.trim()).not.toBe('');
      }
      expect(existsSync(join(PUBLIC, figure.src.en))).toBe(true);
      expect(existsSync(join(PUBLIC, figure.src.de))).toBe(true);
    }
  });

  it('carries the BlogPosting data in the head only while it is open', async () => {
    const { harness } = await open();
    const script = document.getElementById('blog-post-json-ld');
    expect(JSON.parse(script?.textContent ?? '{}')).toMatchObject({
      '@type': 'BlogPosting',
      headline: expect.stringContaining('TypeScript 7.1'),
    });

    await harness.navigateByUrl('/blog');
    expect(document.getElementById('blog-post-json-ld')).toBeNull();
  });

  it('links the findings report as its call to action', async () => {
    const { root } = await open();
    expect(
      root.querySelector('.article-foot a[href^="https"]')?.getAttribute('href')
    ).toBe(REPORT);
  });
});
