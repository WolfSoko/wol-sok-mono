import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  LegalNoticeComponent,
  LegalPageComponent,
} from '@wolsok/shared-legal/pages';

/**
 * The legal notice (Impressum) wolsok.de owes under § 5 DDG, in German
 * (binding) with a short English version, like the privacy policy. It also
 * covers the experiment sites, which link here (#3355).
 */
@Component({
  selector: 'wolsok-impressum',
  imports: [LegalNoticeComponent, LegalPageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './impressum.component.html',
  styleUrl: '../legal/legal-page.scss',
})
export class ImpressumComponent {
  protected readonly sites = [
    'wolsok.de',
    'fourier-analysis.wolsok.de',
    'shader-examples.wolsok.de',
  ] as const;
}
