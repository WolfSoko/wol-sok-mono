import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';

import { GAME_SITE_URL } from '../../../game-site';
import { SideNavComponent } from './side-nav.component';

describe('SideNavComponent', () => {
  let component: SideNavComponent;
  let fixture: ComponentFixture<SideNavComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SideNavComponent, NoopAnimationsModule],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(SideNavComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('links Bacteria Wars on its own site, in a new tab, after the routes', async () => {
    component.open();
    fixture.detectChanges();
    await fixture.whenStable();

    const links = Array.from(
      (
        fixture.nativeElement as HTMLElement
      ).querySelectorAll<HTMLAnchorElement>('app-nav-item a')
    );
    const game = links.at(-1);
    expect(game?.textContent).toContain('Bacteria Wars');
    expect(game?.getAttribute('href')).toBe(GAME_SITE_URL);
    expect(game?.getAttribute('target')).toBe('_blank');
    expect(game?.getAttribute('rel')).toBe('noopener');
    expect(links.some((link) => link.textContent?.includes('Fourier'))).toBe(
      true
    );
  });
});
