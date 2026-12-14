import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  EmailForwardingComponent,
  SiteOwnerComponent,
} from '@wolsok/shared-legal';
import { PrivacySettingsLinkComponent } from '../core/consent/privacy-settings-link.component';
import { SITE_TAGS, usePageTags } from './site-tags';

/**
 * RollaPolla's privacy policy (GDPR Art. 13): who runs the site, what it
 * keeps and where, the usage statistics it uses only with the visitor's
 * consent, and Ezoic's ads. Keep it in step with what the site does - a new
 * purpose asked in Ezoic's Gatekeeper, a new collection or a new third
 * party belongs here in the same change.
 */
@Component({
  selector: 'rap-privacy-page',
  imports: [
    EmailForwardingComponent,
    PrivacySettingsLinkComponent,
    RouterLink,
    SiteOwnerComponent,
  ],
  templateUrl: './privacy.page.html',
  styleUrl: './legal-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class PrivacyPageComponent {
  constructor() {
    usePageTags({
      title: 'Privacy policy | RollaPolla',
      description:
        'How RollaPolla handles your data: polls, votes and chats, sign-in, usage statistics with your consent, and the ads Ezoic shows.',
      socialDescription:
        'How RollaPolla handles your data, and what it uses only with your consent.',
      robots: SITE_TAGS.robots,
    });
  }
}
