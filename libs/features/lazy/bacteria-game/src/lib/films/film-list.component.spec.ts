import { TestBed } from '@angular/core/testing';
import { EVOLUTION_STORAGE_KEY } from '../evolution.service';
import { I18nService } from '../i18n/i18n.service';
import { PROGRESS_STORAGE_KEY } from '../progress.service';
import { GameSettingsService, SETTINGS_STORAGE_KEY } from '../settings.service';
import { LEVELS } from '@wolsok/feat-shared-bacteria-engine';
import { BossFilm } from './boss-film';
import { FilmListComponent } from './film-list.component';
import { FilmScreen } from './film-screen';
import { VICTORY_LEVEL_ID, VictoryFilm } from './victory-film';
import { FILM_WEAPON, WeaponFilm } from './weapon-film';

describe('FilmListComponent', () => {
  let screen: FilmScreen;

  function render(): HTMLElement {
    screen = TestBed.inject(FilmScreen);
    screen.attach();
    const fixture = TestBed.createComponent(FilmListComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  function titles(host: HTMLElement): string[] {
    return Array.from(host.querySelectorAll('button'), (button) =>
      (button.textContent ?? '').replace('play_circle', '').trim()
    );
  }

  /** The level of the victory film, won on this or another device. */
  function winTheLevel(): void {
    localStorage.setItem(
      PROGRESS_STORAGE_KEY,
      JSON.stringify({ medals: { [VICTORY_LEVEL_ID]: { normal: 'bronze' } } })
    );
  }

  /** The weapon with a film, bought on this or another device. */
  function ownTheWeapon(): void {
    localStorage.setItem(
      EVOLUTION_STORAGE_KEY,
      JSON.stringify({ weapons: [FILM_WEAPON] })
    );
  }

  /** The ladder opened `levelId`: the level before it is won. */
  function reach(levelId: string): void {
    const index = LEVELS.findIndex((level) => level.id === levelId);
    localStorage.setItem(
      PROGRESS_STORAGE_KEY,
      JSON.stringify({
        medals: { [LEVELS[index - 1].id]: { normal: 'bronze' } },
      })
    );
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [FilmScreen, VictoryFilm, WeaponFilm, BossFilm],
    });
  });

  /**
   * The language picked, once the game has read its settings - as it does
   * when it opens, long before "How to play".
   */
  function speakGerman(): void {
    TestBed.inject(GameSettingsService);
    TestBed.inject(I18nService).setLanguage('de');
  }

  it('offers the intro and the tutorial, each with what it shows', () => {
    const host = render();

    expect(titles(host)).toEqual(['The petri dish', 'Move and eat']);
    expect(host.querySelectorAll('.about')[1].textContent).toContain(
      'Steer the crosshair over the food'
    );
  });

  it('adds the victory film once its level is won', () => {
    winTheLevel();

    expect(titles(render())).toEqual([
      'The petri dish',
      'Move and eat',
      'Fight in the bloodstream',
    ]);
  });

  it('adds the weapon’s film once the weapon is owned', () => {
    ownTheWeapon();

    const host = render();

    expect(titles(host)).toEqual([
      'The petri dish',
      'Move and eat',
      'Phage Strike',
    ]);
    expect(host.querySelectorAll('.about')[2].textContent).toContain(
      'Phages rain onto a colony'
    );
  });

  it('adds a boss’s film once the player reached its level', () => {
    reach('meltdown');

    const host = render();

    expect(titles(host)).toEqual([
      'The petri dish',
      'Move and eat',
      'Meltdown',
    ]);
    expect(host.querySelectorAll('.about')[2].textContent).toContain(
      'throws its Toxin Bomb'
    );
  });

  it('keeps a boss’s film once the device has shown it, the level locked or not', () => {
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ bossFilmsSeen: ['meltdown', 'leviathan'] })
    );

    expect(titles(render())).toEqual([
      'The petri dish',
      'Move and eat',
      'Meltdown',
      'Leviathan',
    ]);
  });

  it('plays a boss’s film on the stage’s screen', () => {
    reach('leviathan');

    render().querySelectorAll('button')[2].click();

    expect(screen.showing()?.id).toBe('leviathan');
  });

  it('speaks German where the game does', () => {
    winTheLevel();
    ownTheWeapon();
    speakGerman();

    const host = render();

    expect(titles(host)).toEqual([
      'Die Petrischale',
      'Bewegen und fressen',
      'Kampf in der Blutbahn',
      'Phagen-Schlag',
    ]);
    expect(host.querySelector('button')?.getAttribute('aria-label')).toBe(
      'Ansehen: Die Petrischale'
    );
  });

  it.each([
    [0, 'intro'],
    [1, 'tutorial'],
    [2, 'victory'],
    [3, 'phage'],
  ] as const)('plays film %i on the stage’s screen: %s', (index, id) => {
    winTheLevel();
    ownTheWeapon();

    render().querySelectorAll('button')[index].click();

    expect(screen.showing()?.id).toBe(id);
  });
});
