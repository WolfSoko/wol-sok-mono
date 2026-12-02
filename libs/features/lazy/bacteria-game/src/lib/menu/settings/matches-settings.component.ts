import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { TranslatePipe } from '../../i18n/translate.pipe';
import { GameSettingsService } from '../../settings.service';

/** Settings -> Matches: whether matches are recorded, and kept. */
@Component({
  selector: 'feat-lazy-bac-game-matches-settings',
  imports: [MatSlideToggleModule, TranslatePipe],
  template: `
    <mat-slide-toggle
      class="record-local"
      [checked]="settings.value('recordLocal')"
      (change)="settings.set('recordLocal', $event.checked)"
    >
      {{ 'settings.matches.recordLocal' | t }}
    </mat-slide-toggle>
    <p class="section-note">{{ 'settings.matches.recordLocalNote' | t }}</p>
    <mat-slide-toggle
      class="save-matches"
      [checked]="settings.value('saveMatches')"
      [disabled]="!settings.value('recordLocal')"
      (change)="settings.set('saveMatches', $event.checked)"
    >
      {{ 'settings.matches.saveMatches' | t }}
    </mat-slide-toggle>
    <p class="section-note">{{ 'settings.matches.saveMatchesNote' | t }}</p>
  `,
  styleUrl: './settings-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatchesSettingsComponent {
  protected readonly settings = inject(GameSettingsService);
}
