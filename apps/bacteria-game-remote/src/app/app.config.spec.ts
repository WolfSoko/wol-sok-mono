import {
  FullscreenOverlayContainer,
  OverlayContainer,
} from '@angular/cdk/overlay';
import { TestBed } from '@angular/core/testing';
import { Router, RouterOutlet } from '@angular/router';
import { By } from '@angular/platform-browser';
import { AppComponent } from './app.component';
import { appConfig } from './app.config';
import { appRoutes } from './app.routes';

describe('appConfig', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
  });

  it("routes the app's pages", () => {
    expect(TestBed.inject(Router).config).toEqual(appRoutes);
  });

  // Only the element that fills the screen is painted while a page is
  // fullscreen, so dialogs and tooltips must move into it.
  it('puts overlays into the fullscreen element', () => {
    expect(TestBed.inject(OverlayContainer)).toBeInstanceOf(
      FullscreenOverlayContainer
    );
  });

  it('renders the routed page in the root component', () => {
    const fixture = TestBed.createComponent(AppComponent);

    expect(
      fixture.debugElement.query(By.directive(RouterOutlet))
    ).not.toBeNull();
  });
});
