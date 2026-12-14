import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type NoticeSites } from './legal-notice';
import { LegalNoticeComponent } from './legal-notice.component';
import { SITE_OWNER } from './site-owner';

@Component({
  imports: [LegalNoticeComponent],
  template: `
    <wolsok-legal-notice
      [sites]="sites()"
      linkedThirdParties="Seiten Dritter wie GitHub"
      [privacyPath]="privacyPath()"
    />
  `,
})
class HostComponent {
  public readonly sites = signal<NoticeSites>(['a.wolsok.de']);
  public readonly privacyPath = signal<string | undefined>('/privacy');
}

describe('LegalNoticeComponent', () => {
  async function render(
    sites: NoticeSites,
    privacyPath: string | undefined
  ): Promise<HTMLElement> {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.sites.set(sites);
    fixture.componentInstance.privacyPath.set(privacyPath);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  function text(element: Element | null): string {
    return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  function article(page: HTMLElement, lang: 'de' | 'en'): HTMLElement {
    return page.querySelector(`article[lang="${lang}"]`) as HTMLElement;
  }

  it('gives the binding German notice and the English summary, each with the provider and the VAT ID', async () => {
    const page = await render(['a.wolsok.de'], '/privacy');

    expect(page.querySelectorAll('article')).toHaveLength(2);
    for (const [lang, emailLabel] of [
      ['de', 'E-Mail'],
      ['en', 'Email'],
    ] as const) {
      expect(text(article(page, lang))).toContain(SITE_OWNER.vatId);
      const provider = text(
        page.querySelector(`[data-testid="impressum-provider-${lang}"]`)
      );
      for (const part of [SITE_OWNER.name, ...SITE_OWNER.addressLines]) {
        expect(provider).toContain(part);
      }
      expect(provider).toContain(`${emailLabel}: ${SITE_OWNER.email}`);
    }
  });

  it('has the common German sections', async () => {
    const page = await render(['a.wolsok.de'], '/privacy');

    const headings = Array.from(
      article(page, 'de').querySelectorAll('h1, h2')
    ).map(text);
    expect(headings).toEqual([
      'Impressum',
      'Anbieter',
      'Kontakt',
      'Umsatzsteuer-ID',
      'Verbraucherstreitbeilegung',
      'Haftung für Inhalte und Links',
      'Urheberrecht',
    ]);
    expect(text(article(page, 'de'))).toContain('(§ 36 VSBG)');
    expect(text(article(page, 'de'))).toContain(
      'Die Seite verlinkt auf Seiten Dritter wie GitHub; für deren Inhalte'
    );
  });

  it('names one site in the singular', async () => {
    const page = await render(['a.wolsok.de'], '/privacy');

    expect(text(article(page, 'de'))).toContain(
      'MStV für die Seite a.wolsok.de.'
    );
    expect(text(article(page, 'en'))).toContain(
      'a.wolsok.de is run by the provider below'
    );
  });

  it('names several sites in the plural', async () => {
    const page = await render(['a.wolsok.de', 'b.wolsok.de'], '/privacy');

    expect(text(article(page, 'de'))).toContain(
      'MStV für die Seiten a.wolsok.de und b.wolsok.de.'
    );
    expect(text(article(page, 'en'))).toContain(
      'a.wolsok.de and b.wolsok.de are run by the provider below'
    );
  });

  it('links the privacy policy in both languages', async () => {
    const page = await render(['a.wolsok.de'], '/privacy');

    for (const lang of ['de', 'en'] as const) {
      expect(
        article(page, lang).querySelector('a[href="/privacy"]')
      ).not.toBeNull();
    }
  });

  it('drops the privacy sentence without a privacy path', async () => {
    const page = await render(['a.wolsok.de'], undefined);

    expect(page.querySelector('a[href="/privacy"]')).toBeNull();
    expect(text(page)).not.toContain('Datenschutzerklärung');
    expect(text(page)).not.toContain('privacy policy');
  });
});
