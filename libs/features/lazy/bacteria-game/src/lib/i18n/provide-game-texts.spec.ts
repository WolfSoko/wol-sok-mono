import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GAME_TEXTS, I18nService } from './i18n.service';
import { provideGameTexts } from './provide-game-texts';
import { DICTIONARIES } from './texts/dictionaries';

describe('provideGameTexts', () => {
  beforeEach(() =>
    // Without the texts the specs' setup puts on the platform.
    TestBed.configureTestingModule({
      providers: [{ provide: GAME_TEXTS, useValue: null }],
    })
  );

  it('fails loudly while no texts were handed over', () => {
    expect(() => TestBed.inject(I18nService).t('settings.title')).toThrow(
      /provideGameTexts/
    );
  });

  it('hands the texts to the service of the parent injector', () => {
    createEnvironmentInjector(
      [provideGameTexts(DICTIONARIES)],
      TestBed.inject(EnvironmentInjector)
    );

    expect(TestBed.inject(I18nService).t('settings.title')).toBe('Settings');
  });
});
