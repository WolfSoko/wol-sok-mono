import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { GameLanguage } from './game-language';

describe('GameLanguage', () => {
  beforeEach(() => TestBed.resetTestingModule());

  /** The service on a page whose browser prefers these languages. */
  function withBrowser(...languages: string[]): GameLanguage {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: DOCUMENT,
          useValue: { defaultView: { navigator: { languages } } },
        },
      ],
    });
    return TestBed.inject(GameLanguage);
  }

  it('speaks English in the test browser (en-US)', () => {
    const language = TestBed.inject(GameLanguage);

    expect(language.language()).toBe('en');
    expect(language.locale()).toBe('en-GB');
  });

  it("follows the browser's language until the player picks one", () => {
    const language = withBrowser('de-DE', 'en');
    expect(language.language()).toBe('de');
    expect(language.locale()).toBe('de-DE');

    language.setLanguage('en');
    expect(language.language()).toBe('en');
    expect(language.locale()).toBe('en-GB');

    language.setLanguage(null);
    expect(language.language()).toBe('de');
  });

  it('falls back to English for a browser without a language it speaks', () => {
    expect(withBrowser('fr-FR').language()).toBe('en');
  });
});
