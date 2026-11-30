import { GAME_SITE_URL } from '@wolsok/feat-shared-bacteria-engine';
import { I18nService } from '../i18n/i18n.service';
import { TestBed } from '@angular/core/testing';
import {
  filmAbout,
  FILM_IDS,
  INTRO_TITLE_FROM_MS,
  FILMS,
  filmSources,
  filmTitle,
} from './film-catalog';

describe('the film catalog', () => {
  it('fetches a film from the site the game runs on where that is its own', () => {
    expect(filmSources('intro', true)).toEqual({
      video: '/videos/title-dish.mp4',
      poster: '/videos/title-dish.jpg',
    });
  });

  it('fetches a film from the game’s site inside the showcase', () => {
    expect(filmSources('victory', false)).toEqual({
      video: `${GAME_SITE_URL}/videos/bacteria-fight.mp4`,
      poster: `${GAME_SITE_URL}/videos/bacteria-fight.jpg`,
    });
  });

  it.each(FILM_IDS)('has a name and a line for %s in both languages', (id) => {
    const i18n = TestBed.inject(I18nService);
    for (const language of ['en', 'de'] as const) {
      i18n.setLanguage(language);

      expect(i18n.t(filmTitle(id))).not.toBe(filmTitle(id));
      expect(i18n.t(filmAbout(id))).not.toBe(filmAbout(id));
    }
  });

  it('shows only the tutorial’s line over its picture', () => {
    expect(FILM_IDS.filter((id) => FILMS[id].captioned)).toEqual(['tutorial']);
  });

  it('shows the game’s name only over the intro, once its dish has settled', () => {
    expect(
      FILM_IDS.filter((id) => FILMS[id].titleFromMs !== null).map((id) => [
        id,
        FILMS[id].titleFromMs,
      ])
    ).toEqual([['intro', INTRO_TITLE_FROM_MS]]);
  });
});
