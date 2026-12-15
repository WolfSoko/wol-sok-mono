import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  EmailForwardingComponent,
  SITE_OWNER,
  SiteOwnerComponent,
} from '@wolsok/shared-legal';
import { LegalPageComponent } from '@wolsok/shared-legal/pages';

@Component({
  selector: 'wolsok-privacy',
  imports: [EmailForwardingComponent, LegalPageComponent, SiteOwnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './privacy.component.html',
  styleUrl: '../legal/legal-page.scss',
})
export class PrivacyComponent {
  /** For the email in the English summary. */
  protected readonly owner = SITE_OWNER;
}
