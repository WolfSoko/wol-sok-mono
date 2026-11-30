import { TestBed } from '@angular/core/testing';
import { stubReducedMotion } from '../../testing/media-stubs';
import { I18nService } from '../i18n/i18n.service';
import { FilmButtonComponent } from './film-button.component';
import type { FilmId } from './film-catalog';
import { FilmScreen } from './film-screen';

describe('FilmButtonComponent', () => {
  let screen: FilmScreen;

  function render(film: FilmId): HTMLButtonElement {
    screen = TestBed.inject(FilmScreen);
    screen.attach();
    const fixture = TestBed.createComponent(FilmButtonComponent);
    fixture.componentRef.setInput('film', film);
    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector(
      'button'
    );
    if (button === null) {
      throw new Error('no button');
    }
    return button;
  }

  beforeEach(() => TestBed.configureTestingModule({ providers: [FilmScreen] }));

  it('is named after its film, and says what it does to a screen reader', () => {
    const button = render('tutorial');

    expect(button.textContent).toContain('Move and eat');
    expect(button.getAttribute('aria-label')).toBe('Watch: Move and eat');
  });

  it('speaks German where the game does', () => {
    TestBed.inject(I18nService).setLanguage('de');

    const button = render('phage');

    expect(button.textContent).toContain('Phagen-Schlag');
    expect(button.getAttribute('aria-label')).toBe('Ansehen: Phagen-Schlag');
  });

  it('plays its film on the stage’s screen', () => {
    render('victory').click();

    expect(screen.showing()?.id).toBe('victory');
  });

  it('plays a film the player asks for whatever the system says about motion', () => {
    const restore = stubReducedMotion(true);

    render('intro').click();

    expect(screen.showing()?.id).toBe('intro');
    restore();
  });

  it('asks for nothing while another film shows', () => {
    const button = render('tutorial');
    void screen.play('intro');

    button.click();

    expect(screen.showing()?.id).toBe('intro');
  });
});
