import { DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { PageTags } from '@wolsok/shared-page-tags';
import { filter } from 'rxjs';
import { removeAdScript } from './ad-script';
import { PageData } from './page-data';
import { I18nService } from './i18n/i18n.service';

export const SITE_URL = 'https://wolsok.de';

/**
 * Keeps the title, description, canonical URL, robots and Open Graph tags
 * (through `PageTags`) in step with the route and the language, so every
 * prerendered page carries its own (in English, the language the pages are
 * prerendered in) and a switch of the language renames the tab.
 */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly pageTags = inject(PageTags);
  private readonly document = inject(DOCUMENT);
  private readonly i18n = inject(I18nService);
  private readonly navigated = signal(0);

  public constructor() {
    effect(() => {
      if (this.navigated() > 0) {
        this.update();
      }
    });
  }

  public init(): void {
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => this.navigated.update((count) => count + 1));
  }

  private update(): void {
    let route = this.route.snapshot;
    while (route.firstChild) {
      route = route.firstChild;
    }
    const { title, description, type, noindex } =
      route.data as Partial<PageData>;
    const path = this.router.url.split(/[?#]/)[0];
    this.pageTags.set({
      title: title && this.i18n.pick(title),
      description: description && this.i18n.pick(description),
      type: type ?? 'website',
      url: SITE_URL + path,
      noindex: noindex ?? false,
    });
    if (noindex) {
      // The not-found page is served under every unknown URL: no ads on a
      // page without content.
      removeAdScript(this.document);
    }
  }
}
