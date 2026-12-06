import { ChangeDetectionStrategy, Component } from '@angular/core';
import { OWNER_LEGAL_PAGES } from './owner-legal-pages';

/**
 * A footer line linking the owner's privacy policy and legal notice on
 * wolsok.de, for a site without legal pages of its own (the experiment
 * sites, #3355). Its labels are English, the language of those sites; the
 * links take `--legal-links-color`.
 */
@Component({
  selector: 'wolsok-legal-links',
  template: `
    <nav aria-label="Legal">
      <a [href]="pages.privacy">Privacy policy</a>
      <a [href]="pages.impressum">Legal notice</a>
    </nav>
  `,
  styles: `
    :host {
      display: block;
      padding: 8px 16px;
      font-size: 0.875rem;
    }

    nav {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 16px;
    }

    a {
      color: var(--legal-links-color, LinkText);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LegalLinksComponent {
  protected readonly pages = OWNER_LEGAL_PAGES;
}
