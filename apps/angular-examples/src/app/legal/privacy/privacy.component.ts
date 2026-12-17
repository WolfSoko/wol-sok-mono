import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  EmailForwardingComponent,
  SITE_OWNER,
  SiteOwnerComponent,
} from '@wolsok/shared-legal';
import { LegalPageComponent } from '@wolsok/shared-legal/pages';

/**
 * The privacy policy of angularexamples.wolsok.de, in German (binding) with
 * an English summary, as on wolsok.de. It names every service the shell
 * and its experiments use: a new one goes in here in the same change.
 */
@Component({
  selector: 'app-privacy',
  imports: [EmailForwardingComponent, LegalPageComponent, SiteOwnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './privacy.component.html',
  styleUrl: '../legal-page.scss',
})
export class PrivacyComponent {
  /** For the email in the English summary. */
  protected readonly owner = SITE_OWNER;
}
