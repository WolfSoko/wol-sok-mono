import { TestBed } from '@angular/core/testing';
import { GameLanguage } from '@wolsok/feat-bacteria-game-kit';
import { AdminI18n } from './admin-i18n.service';

describe('AdminI18n', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('speaks the language the game speaks, from the one GameLanguage', () => {
    const i18n = TestBed.inject(AdminI18n);
    expect(i18n.t('title')).toBe('Bacteria Wars admin');
    expect(i18n.locale()).toBe('en-GB');

    // What the game's I18nService.setLanguage hands on to (#3218).
    TestBed.inject(GameLanguage).setLanguage('de');

    expect(i18n.t('title')).toBe('Bacteria Wars Verwaltung');
    expect(i18n.locale()).toBe('de-DE');
  });

  it("names the simulation resolutions as the game's settings do", () => {
    const i18n = TestBed.inject(AdminI18n);
    const names = () =>
      ['low', 'normal', 'high', 'ultra'].map((grid) => i18n.gridName(grid));

    expect(names()).toEqual(['Low', 'Normal', 'High', 'Ultra']);

    TestBed.inject(GameLanguage).setLanguage('de');
    expect(names()).toEqual(['Niedrig', 'Normal', 'Hoch', 'Ultra']);
  });

  it('shows a resolution the game does not name as its id', () => {
    expect(TestBed.inject(AdminI18n).gridName('gigantic')).toBe('gigantic');
  });
});
