import { Injectable, inject } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { PageTags } from '@wolsok/shared-page-tags';
import { merge, of } from 'rxjs';
import { filter, map, switchMap } from 'rxjs/operators';

import type { MainNavRouteData } from '../app-routing';

export const SITE_URL = 'https://angularexamples.wolsok.de';
export const SITE_NAME = 'Angular Examples by wolsok';
export const DEFAULT_DESCRIPTION =
  'Interactive Angular showcase by Wolfram Sokollek: WebGL shaders, ' +
  'TensorFlow.js, gpu.js, WebAssembly, Fourier analysis, Mandelbrot deep ' +
  'zoom and Module Federation demos.';

/**
 * Keeps title, description, canonical URL and the Open Graph tags (through
 * `PageTags`) and the Twitter tags in sync with the active route.
 */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly pageTags = inject(PageTags);
  private readonly meta = inject(Meta);

  public constructor() {
    const navigationEnd$ = this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd)
    );
    // also cover a navigation that finished before this service was created
    const alreadyNavigated$ = of(null).pipe(
      filter(() => this.router.navigated)
    );

    merge(alreadyNavigated$, navigationEnd$)
      .pipe(
        switchMap(() => this.deepestPrimaryRoute().data),
        map((data) => data as Partial<MainNavRouteData>)
      )
      .subscribe((data) => this.update(data));
  }

  public update(data: Partial<MainNavRouteData>): void {
    const pageTitle =
      data.linkText && data.linkText !== 'Home'
        ? `${data.linkText} | ${SITE_NAME}`
        : SITE_NAME;
    const description = data.description ?? DEFAULT_DESCRIPTION;
    const url = SITE_URL + this.router.url.split(/[?#]/)[0];

    this.pageTags.set({ title: pageTitle, description, url });
    // Only this site sets twitter:* beside the Open Graph tags.
    this.meta.updateTag({ name: 'twitter:title', content: pageTitle });
    this.meta.updateTag({ name: 'twitter:description', content: description });
  }

  private deepestPrimaryRoute(): ActivatedRoute {
    let route = this.activatedRoute;
    while (route.firstChild != null && route.firstChild.outlet === 'primary') {
      route = route.firstChild;
    }
    return route;
  }
}
