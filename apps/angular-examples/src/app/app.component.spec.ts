import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { RouterModule } from '@angular/router';
import { LoadingWaveDirective } from '@wolsok/loading-wave';
import { Angulartics2GoogleTagManager } from 'angulartics2';
import { AppComponent } from './app.component';
import { APP_VERSION } from './core/app-version.token';
import { ServiceWorkerLogUpdateService } from './core/service-worker-log-update.service';
import { ServiceWorkerUpdateService } from './core/service-worker-update.service';
import { MainToolbarComponent } from './feature/main-toolbar/main-toolbar.component';
import { SideNavComponent } from './feature/navigation/side-nav/side-nav.component';
import { ROUTER_LINKS } from './router-links.token';

jest.mock('@angular/fire/auth', () => ({
  getAuth: jest.fn(),
  provideAuth: jest.fn(),
}));
jest.mock('./core/stop-headline-animation-when-not-visible');
describe('AppComponent', () => {
  const createComp = (version: string | undefined) => {
    TestBed.configureTestingModule({
      imports: [AppComponent, RouterModule.forRoot([])],
      providers: [
        { provide: ROUTER_LINKS, useValue: [] },
        {
          provide: Angulartics2GoogleTagManager,
          useValue: { startTracking: jest.fn() },
        },
        {
          provide: ServiceWorkerLogUpdateService,
          useValue: { startLogging: jest.fn() },
        },
        {
          provide: ServiceWorkerUpdateService,
          useValue: { startLogging: jest.fn() },
        },
        { provide: APP_VERSION, useValue: version },
      ],
    });
    TestBed.overrideComponent(SideNavComponent, {
      remove: { templateUrl: '' },
      add: { template: '<div>SideNavComp</div><ng-content />' },
    });
    TestBed.overrideComponent(MainToolbarComponent, {
      set: { template: '<div>ToolbarComp</div>' },
    });
    const fixture: ComponentFixture<AppComponent> =
      TestBed.createComponent(AppComponent);

    const comp: AppComponent = fixture.componentInstance;
    fixture.detectChanges();
    return {
      fixture: fixture,
      component: comp,
    };
  };

  it('should create the app', () => {
    const { component } = createComp('1.0.0');
    expect(component).toBeTruthy();
  });

  it('should inform about the app version', () => {
    const expectedVersion = '1.0.0-test';
    const { fixture } = createComp('1.0.0-test');
    fixture.detectChanges();
    const versionDiv = fixture.debugElement.query(By.css('.app-version'))
      .nativeElement as HTMLDivElement;
    expect(versionDiv.textContent).toEqual(
      'angular-examples@' + expectedVersion
    );
  });

  it('should set app version to next version is not given', () => {
    const { fixture } = createComp(undefined);
    fixture.detectChanges();
    const versionDiv = fixture.debugElement.query(By.css('.app-version'))
      .nativeElement as HTMLDivElement;
    expect(versionDiv.textContent).toEqual('angular-examples@next');
  });

  it('links the privacy policy and the legal notice from the footer', () => {
    const { fixture } = createComp('1.0.0');
    const links = fixture.debugElement
      .queryAll(By.css('footer a'))
      .map((link) => link.nativeElement as HTMLAnchorElement)
      .map((link) => [link.getAttribute('href'), link.textContent?.trim()]);
    expect(links).toEqual([
      ['/privacy', 'Privacy policy'],
      ['/impressum', 'Legal notice'],
    ]);
  });

  it('lays the loading wave behind the content, idle while no page loads', () => {
    const { fixture } = createComp('1.0.0');
    const wave = fixture.debugElement
      .query(By.css('.content-section'))
      .injector.get(LoadingWaveDirective);
    expect(wave.wsLoadingWave()).toBe(false);
  });
});
