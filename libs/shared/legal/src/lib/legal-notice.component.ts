import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { joinSites, type NoticeSites } from './legal-notice';
import { SITE_OWNER } from './site-owner';
import { SiteOwnerComponent } from './site-owner.component';

/**
 * The legal notice (Impressum) a site of the owner owes under § 5 DDG and
 * § 18 Abs. 1 MStV: the German version, which is binding, and a short
 * English one, each an `<article>` with its `lang`. Its sections (provider,
 * contact, VAT ID, dispute resolution, liability, copyright) are the same
 * for every site; the inputs hold what differs. It styles nothing: put it
 * into a `<wolsok-legal-page>`.
 */
@Component({
  selector: 'wolsok-legal-notice',
  imports: [RouterLink, SiteOwnerComponent],
  templateUrl: './legal-notice.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LegalNoticeComponent {
  /** The sites the notice covers, by host name (`wolsok.de`): at least one. */
  public readonly sites = input.required<NoticeSites>();
  /**
   * What the site links to, as the liability section's German sentence
   * goes on after "Die Seite verlinkt auf": `Seiten Dritter wie GitHub`.
   */
  public readonly linkedThirdParties = input.required<string>();
  /** The router path of the site's privacy policy, linked in both languages. */
  public readonly privacyPath = input.required<string>();

  protected readonly owner = SITE_OWNER;
  /** The sites as running text per language, and whether there are several. */
  protected readonly covered = computed(() => {
    const sites = this.sites();
    return {
      de: joinSites(sites, 'de'),
      en: joinSites(sites, 'en'),
      several: sites.length > 1,
    };
  });
}
