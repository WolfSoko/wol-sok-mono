import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  LegalNoticeComponent,
  LegalPageComponent,
} from '@wolsok/shared-legal/pages';

/**
 * The legal notice (Impressum) angularexamples.wolsok.de owes under § 5 DDG,
 * in German (binding) with a short English version, like the privacy policy.
 */
@Component({
  selector: 'app-impressum',
  imports: [LegalNoticeComponent, LegalPageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './impressum.component.html',
  styleUrl: '../legal-page.scss',
})
export class ImpressumComponent {
  protected readonly sites = ['angularexamples.wolsok.de'] as const;
}
