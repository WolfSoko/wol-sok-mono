import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { StatsConsent } from '../../stats-consent/stats-consent.service';
import { TranslatePipe } from '../../i18n/translate.pipe';

/**
 * Settings -> Privacy: the usage statistics' switch - offered only where
 * the game measures (`StatsConsent.available`).
 */
@Component({
  selector: 'feat-lazy-bac-game-privacy-settings',
  imports: [MatSlideToggleModule, TranslatePipe],
  template: `
    <mat-slide-toggle
      class="usage-stats"
      [checked]="stats.granted()"
      (change)="stats.decide($event.checked)"
    >
      {{ 'settings.privacy.stats' | t }}
    </mat-slide-toggle>
    <p class="section-note">{{ 'settings.privacy.statsNote' | t }}</p>
  `,
  styleUrl: './settings-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivacySettingsComponent {
  protected readonly stats = inject(StatsConsent);
}
