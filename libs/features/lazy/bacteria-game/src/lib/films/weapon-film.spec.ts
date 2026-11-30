import { TestBed } from '@angular/core/testing';
import { WEAPONS } from '@wolsok/feat-shared-bacteria-engine';
import { earnXp } from '../../testing/earn-xp';
import { settle } from '../../testing/fullscreen-stubs';
import { stubReducedMotion } from '../../testing/media-stubs';
import { EVOLUTION_STORAGE_KEY, EvolutionService } from '../evolution.service';
import { FilmScreen } from './film-screen';
import { FilmSession } from './film-session';
import { FILM_WEAPON, WeaponFilm } from './weapon-film';

describe('the weapon with a film', () => {
  it('is the phage strike', () => {
    expect(FILM_WEAPON).toBe('phage-strike');
    expect(WEAPONS.map((weapon) => weapon.id)).toContain(FILM_WEAPON);
  });
});

describe('WeaponFilm', () => {
  let screen: FilmScreen;
  let film: WeaponFilm;

  /** A stage with a film player on it. */
  function stage(): void {
    TestBed.configureTestingModule({ providers: [FilmScreen, WeaponFilm] });
    screen = TestBed.inject(FilmScreen);
    screen.attach();
    film = TestBed.inject(WeaponFilm);
  }

  /** The weapon was bought and the purchase's own moment has played. */
  function bought(weapon = FILM_WEAPON): Promise<void> {
    return film.bought(weapon);
  }

  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => jest.useRealTimers());

  it('plays as it is told of the purchase: the screen has let its own moment play', () => {
    stage();

    void bought();

    expect(screen.showing()?.id).toBe('phage');
  });

  it('resolves once the film is over, however it ended', async () => {
    stage();
    let over = false;
    void bought().then(() => {
      over = true;
    });
    await settle();
    expect(over).toBe(false);

    screen.close();
    await settle();

    expect(over).toBe(true);
  });

  it.each(
    WEAPONS.map((weapon) => weapon.id).filter((id) => id !== FILM_WEAPON)
  )('plays nothing for %s', async (weapon) => {
    stage();

    await bought(weapon);

    expect(screen.showing()).toBeNull();
    expect(TestBed.inject(FilmSession).weaponFilmOffered).toBe(false);
  });

  it('plays once per visit: a re-buy after a reset of the evolution brings it no second time', async () => {
    stage();
    void bought();
    screen.close();
    await settle();

    await bought();

    expect(screen.showing()).toBeNull();
  });

  it('does not play where the system asks for less motion: the tap asked for a weapon', async () => {
    const restore = stubReducedMotion(true);
    stage();

    await bought();

    expect(screen.showing()).toBeNull();
    restore();
  });

  it('leaves a film that shows alone, and keeps its turn for a later purchase', async () => {
    stage();
    void screen.play('intro');

    await bought();

    expect(screen.showing()?.id).toBe('intro');
    expect(TestBed.inject(FilmSession).weaponFilmOffered).toBe(false);
  });

  describe('to watch again', () => {
    it('is locked while the weapon is not owned', () => {
      stage();

      expect(film.unlocked()).toBe(false);
    });

    it('opens with the purchase and closes with the reset that gives the weapon back', () => {
      earnXp(5_000);
      stage();
      const evolution = TestBed.inject(EvolutionService);

      expect(evolution.buyWeapon(FILM_WEAPON)).toBe(true);
      expect(film.unlocked()).toBe(true);

      evolution.reset();
      expect(film.unlocked()).toBe(false);
    });

    it('is open to a player who bought the weapon on another device', () => {
      localStorage.setItem(
        EVOLUTION_STORAGE_KEY,
        JSON.stringify({ weapons: [FILM_WEAPON] })
      );
      stage();

      expect(film.unlocked()).toBe(true);
    });
  });
});
