import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { LoadingWaveDirective } from '@wolsok/loading-wave';
import { Angulartics2GoogleTagManager } from 'angulartics2';
import { Environment } from '../environments/environment.type';
import { MainNavRoutes } from './app-routing';
import { ENV_TOKEN } from './core/env.token';
import { navigationLoading } from './core/navigation-loading';
import { SeoService } from './core/seo.service';
import { MainToolbarComponent } from './feature/main-toolbar/main-toolbar.component';
import { SideNavComponent } from './feature/navigation/side-nav/side-nav.component';
import { LEGAL_ROUTES } from './legal/legal.routes';
import { ROUTER_LINKS } from './router-links.token';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LoadingWaveDirective,
    MainToolbarComponent,
    SideNavComponent,
    RouterLink,
    RouterOutlet,
  ],
})
export class AppComponent {
  // inject seo service to keep title and meta tags in sync with the route
  private _seoService = inject(SeoService);
  routerLinks = inject<MainNavRoutes>(ROUTER_LINKS);
  private env = inject<Environment>(ENV_TOKEN);

  appVersion = signal('');
  /** the privacy policy and the legal notice, linked from the footer */
  protected readonly legalRoutes = LEGAL_ROUTES;
  /** a lazy page or remote is still loading: the content shows the loading wave */
  protected readonly navigating = navigationLoading();

  constructor() {
    const gtmManager = inject(Angulartics2GoogleTagManager);
    const env = this.env;

    gtmManager.startTracking();
    this.appVersion.set(`angular-examples@${env.version ?? 'next'}`);
  }
}
