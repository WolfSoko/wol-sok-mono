import { TestBed } from '@angular/core/testing';
import { stubReducedMotion } from '../../testing/media-stubs';
import { I18nService } from '../i18n/i18n.service';
import { PROGRESS_STORAGE_KEY } from '../progress.service';
import { FilmListComponent } from './film-list.component';
import { FilmScreen } from './film-screen';
import { VICTORY_LEVEL_ID, VictoryFilm } from './victory-film';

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

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [FilmScreen, VictoryFilm] });
  });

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

  it('names each button for what it does', () => {
    const button = render().querySelectorAll('button')[1];

    expect(button.getAttribute('aria-label')).toBe('Watch: Move and eat');
  });

  it('speaks German where the game does', () => {
    winTheLevel();
    TestBed.inject(I18nService).setLanguage('de');

    const host = render();

    expect(titles(host)).toEqual([
      'Die Petrischale',
      'Bewegen und fressen',
      'Kampf in der Blutbahn',
    ]);
    expect(host.querySelector('button')?.getAttribute('aria-label')).toBe(
      'Ansehen: Die Petrischale'
    );
  });

  it.each([
    [0, 'intro'],
    [1, 'tutorial'],
    [2, 'victory'],
  ] as const)('plays film %i on the stage’s screen: %s', (index, id) => {
    winTheLevel();

    render().querySelectorAll('button')[index].click();

    expect(screen.showing()?.id).toBe(id);
  });

  it('plays a film the player asks for whatever the system says about motion', () => {
    const restore = stubReducedMotion(true);

    render().querySelector('button')?.click();

    expect(screen.showing()?.id).toBe('intro');
    restore();
  });
});
