import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  inject,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ThemeService } from '@wolsok/shared-theme';
import { openPrivacySettings } from './ads/ezoic';
import { I18nService } from './i18n/i18n.service';
import { LANGUAGES } from '@wolsok/utils-i18n';
import { SeoService } from './seo.service';

@Component({
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatButtonModule,
    MatButtonToggleModule,
  ],
  selector: 'wolsok-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  protected readonly year = new Date().getFullYear();
  protected readonly languages = LANGUAGES;
  protected readonly i18n = inject(I18nService);
  protected readonly t = this.i18n.texts;
  protected readonly theme = inject(ThemeService);
  private readonly document = inject(DOCUMENT);

  public constructor() {
    inject(SeoService).init();
  }

  /**
   * Opens Gatekeeper's privacy center in place of following the link; where
   * Gatekeeper cannot (outside its GDPR regions, blocked, not loaded), the
   * link leads to the privacy policy's ads section. A click meant for a new
   * tab or window stays the browser's.
   */
  protected onPrivacySettingsClick(event: MouseEvent): void {
    const newTab =
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey;
    const view = this.document.defaultView;
    if (!newTab && view && openPrivacySettings(view)) {
      event.preventDefault();
    }
  }
}
