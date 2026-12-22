import { TestBed } from '@angular/core/testing';
import { GameLanguage } from '@wolsok/feat-bacteria-game-kit/language';
import { I18nService } from '@wolsok/feat-lazy-bac-game/start';

/**
 * The game and its admin area (`/admin`) run in this app and speak one
 * language: the admin reads the root `GameLanguage` of the game kit, which
 * the game's `I18nService` hands its language on to (#3218).
 */
describe('the language of the game and its admin area', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('is one: what the game picks is what the admin reads', () => {
    const game = TestBed.inject(I18nService);
    const admin = TestBed.inject(GameLanguage);

    game.setLanguage('de');
    expect(admin.language()).toBe('de');
    expect(admin.locale()).toBe('de-DE');

    game.setLanguage(null);
    expect(admin.language()).toBe(game.language());
  });
});
