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
});
