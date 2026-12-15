import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { PrivacyComponent } from './privacy.component';

describe('PrivacyComponent', () => {
  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'privacy', component: PrivacyComponent }]),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/privacy');
    return harness.routeNativeElement as HTMLElement;
  }

  function text(page: HTMLElement, testId: string): string {
    return (
      page.querySelector(`[data-testid="${testId}"]`)?.textContent ?? ''
    ).replace(/\s+/g, ' ');
  }

  it('names the forwarding of emails, in German and English', async () => {
    const page = await render();

    expect(text(page, 'privacy-email-de')).toContain(
      'leitet der Dienst ImprovMX'
    );
    expect(text(page, 'privacy-email-en')).toContain(
      'forwards the message to our Gmail inbox'
    );
  });

  it('covers the experiment sites that link here, in German and English (#3355)', async () => {
    const page = await render();

    for (const [testId, words] of [
      [
        'privacy-experiments-de',
        [
          'fourier-analysis.wolsok.de',
          'shader-examples.wolsok.de',
          'Cloud Firestore',
          'hat keine Anmeldung',
          'einmal am Tag einen Eintrag mit dem Datum und der Version',
          'Mikrofon',
          'p5',
        ],
      ],
      [
        'privacy-experiments-en',
        [
          'fourier-analysis.wolsok.de',
          'shader-examples.wolsok.de',
          'Cloud Firestore',
          'the site has no sign-in',
          'a daily entry with the date and its library version',
          'microphone',
          'p5',
        ],
      ],
    ] as const) {
      for (const word of words) {
        expect(text(page, testId)).toContain(word);
      }
      // The shader examples start no Firebase Authentication since #3354.
      expect(text(page, testId)).not.toContain('Firebase Authentication');
      expect(text(page, testId)).not.toMatch(/Anmeldestatus|sign-in state/);
    }
  });

  describe('ads through Ezoic (#3466)', () => {
    function links(page: HTMLElement, testId: string): string[] {
      return [
        ...page.querySelectorAll(`[data-testid="${testId}"] a[href]`),
      ].map((link) => link.getAttribute('href') ?? '');
    }

    it('names Ezoic and its consent in the German section the footer links to', async () => {
      const page = await render();
      const section = text(page, 'privacy-ads-de');

      expect(page.querySelector('#ads')?.textContent).toContain(
        'Werbung mit Ezoic'
      );
      for (const words of [
        'Ezoic Inc., 6023 Innovation Way, Carlsbad, California 92009, USA',
        'Über Ezoic können auch Werbepartner wie Google AdSense Anzeigen ausliefern',
        'Gatekeeper, eine nach dem IAB Transparency & Consent Framework registrierte Einwilligungsplattform',
        'Art. 6 Abs. 1 lit. a DSGVO, § 25 Abs. 1 TDDDG',
        'Ohne Einwilligung zeigt Ezoic höchstens nicht personalisierte Anzeigen.',
        'über den Link „Datenschutz-Einstellungen" unten auf jeder Seite ändern oder widerrufen',
        'Ezoic Inc. ist unter dem EU-US Data Privacy Framework zertifiziert (Art. 45 DSGVO)',
      ]) {
        expect(section).toContain(words);
      }
      expect(links(page, 'privacy-ads-de')).toEqual([
        'https://www.ezoic.com/privacy-policy/',
        'https://www.ezoic.com/privacy-policy/advertising-partners/',
      ]);
    });

    it("quotes Ezoic's required wording in English", async () => {
      const page = await render();
      const section = text(page, 'privacy-ads-en');

      for (const words of [
        'This website uses the services of Ezoic Inc. (“Ezoic”), including to manage third-party interest-based advertising.',
        'rejecting cookies does not eliminate advertisements but will result in non-personalized advertising',
        'Email (in a hashed or encrypted form)',
        'to create audience segments for targeted advertising across different devices, browsers, and apps.',
      ]) {
        expect(section).toContain(words);
      }
      expect(links(page, 'privacy-ads-en')).toEqual([
        'https://allaboutcookies.org/',
        'https://youradchoices.com/',
        'https://ezoic.com/privacy/',
        'https://www.ezoic.com/privacy-policy/advertising-partners/',
      ]);
    });

    it('names AdSense only as a partner through Ezoic', async () => {
      const page = await render();
      const all = (page.textContent ?? '').replace(/\s+/g, ' ');

      expect(all).not.toContain('Werbung mit Google AdSense');
      expect(all).not.toContain('shows ads through Google AdSense');
      expect(all).toContain('shows ads through Ezoic');
      expect(text(page, 'privacy-experiments-de')).toContain(
        'Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland'
      );
    });
  });
});
