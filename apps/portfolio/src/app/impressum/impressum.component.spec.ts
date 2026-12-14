import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SITE_OWNER } from '@wolsok/shared-legal';
import { ImpressumComponent } from './impressum.component';

describe('ImpressumComponent', () => {
  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'impressum', component: ImpressumComponent }]),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/impressum');
    return harness.routeNativeElement as HTMLElement;
  }

  function text(element: Element | null): string {
    return (element?.textContent ?? '').replace(/\s+/g, ' ');
  }

  it('names the provider with the postal address, the email and the VAT ID, in German and English', async () => {
    const page = await render();

    const articles = page.querySelectorAll('article');
    expect(articles).toHaveLength(2);
    for (const article of articles) {
      expect(article.textContent).toContain(SITE_OWNER.vatId);
    }
    for (const [language, emailLabel] of [
      ['de', 'E-Mail'],
      ['en', 'Email'],
    ]) {
      const provider = text(
        page.querySelector(`[data-testid="impressum-provider-${language}"]`)
      );
      for (const part of [SITE_OWNER.name, ...SITE_OWNER.addressLines]) {
        expect(provider).toContain(part);
      }
      expect(provider).toContain(`${emailLabel}: ${SITE_OWNER.email}`);
    }
  });

  it('links to the privacy policy', async () => {
    const page = await render();

    expect(page.querySelector('a[href="/privacy"]')).not.toBeNull();
  });

  it('covers the experiment sites that link here, in German and English (#3355)', async () => {
    const page = await render();

    const articles = Array.from(page.querySelectorAll('article'));
    expect(articles).toHaveLength(2);
    for (const article of articles) {
      expect(text(article)).toContain('fourier-analysis.wolsok.de');
      expect(text(article)).toContain('shader-examples.wolsok.de');
    }
  });

  it('names the third parties the site links to in the liability section', async () => {
    const page = await render();

    expect(text(page.querySelector('article[lang="de"]'))).toContain(
      'Die Seite verlinkt auf Seiten Dritter wie GitHub, npm und Google Play; für deren Inhalte'
    );
  });

  it('links the privacy policy from the English summary too', async () => {
    const page = await render();

    const english = page.querySelector('article[lang="en"]');
    expect(english?.querySelector('a[href="/privacy"]')).not.toBeNull();
    expect(text(english)).toContain(
      'How the site handles your data is in the privacy policy.'
    );
  });
});
