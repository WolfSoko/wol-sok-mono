import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { GAME_SITE_URL } from '../../../../game-site';
import { AboutComponent } from './about.component';

describe('AboutComponent', () => {
  function experimentLinks(): HTMLAnchorElement[] {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(AboutComponent);
    fixture.detectChanges();
    return Array.from(
      (
        fixture.nativeElement as HTMLElement
      ).querySelectorAll<HTMLAnchorElement>('.description app-nav-item a')
    );
  }

  it('lists the experiments, then Bacteria Wars on its own site in a new tab', () => {
    const links = experimentLinks();
    const game = links.at(-1);

    expect(links.some((link) => link.textContent?.includes('Fourier'))).toBe(
      true
    );
    expect(game?.textContent).toContain('Bacteria Wars');
    expect(game?.getAttribute('href')).toBe(GAME_SITE_URL);
    expect(game?.getAttribute('target')).toBe('_blank');
    expect(game?.getAttribute('rel')).toBe('noopener');
  });
});
