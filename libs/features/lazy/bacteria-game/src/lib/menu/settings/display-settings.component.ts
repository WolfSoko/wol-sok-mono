import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { FRONT_LOOKS } from '@wolsok/feat-bacteria-rendering';
import {
  arenaLockText,
  levelNameText,
  LEVELS,
  SCREEN_RESOLUTIONS,
  SIM_RESOLUTIONS,
} from '@wolsok/feat-shared-bacteria-engine';
import { Size } from '../../fullscreen';
import { GameTextPipe } from '../../i18n/game-text.pipe';
import { TranslationKey } from '../../i18n/game-texts';
import { TranslatePipe } from '../../i18n/translate.pipe';
import { GameSettingsService } from '../../settings.service';
import { onGameSite } from '../../support/game-support';
import { VAPORIZE_DURATIONS, VAPORIZE_QUALITIES } from '../../vaporize-effect';

/**
 * Settings -> Display: the arena every level is drawn in, how finely the
 * war is simulated and drawn, how the arena turns to dust, how the fronts
 * show who is winning, the dish's ambience, the adaptive sharpness and
 * whether the intro film opens the game.
 */
@Component({
  selector: 'feat-lazy-bac-game-display-settings',
  imports: [
    GameTextPipe,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatSelectModule,
    MatSlideToggleModule,
    TranslatePipe,
  ],
  templateUrl: './display-settings.component.html',
  styleUrls: ['./settings-page.scss', './display-settings.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DisplaySettingsComponent {
  protected readonly settings = inject(GameSettingsService);
  /**
   * True where the intro film opens the game - its own site: inside the
   * showcase its switch is left out.
   */
  protected readonly opensWithFilm = onGameSite();

  /** True while a match is on: the resolutions wait for the next. */
  public readonly locked = input(false);
  /** The arena in cells at the chosen simulation resolution. */
  public readonly arenaSize = input.required<Size>();
  /** Why each level's arena is still locked, by level id. */
  public readonly arenaLocks = input<Readonly<Record<string, string>>>({});
  /** The arena every level is drawn in, null for each its own. */
  public readonly activeArena = input<string | null>(null);

  /** The levels for the arena picker, each with why its arena is locked. */
  protected readonly levels = LEVELS.map((level) => ({
    id: level.id,
    name: levelNameText(level),
    lock: arenaLockText(level.id),
  }));
  /** The select's value for each level in its own arena - Material reads null as none chosen. */
  protected readonly ownArena = 'own';
  protected readonly simResolutions = SIM_RESOLUTIONS.map(({ id }) => ({
    id,
    label: `settings.display.simResolutions.${id}` satisfies TranslationKey,
  }));
  protected readonly screenResolutions = SCREEN_RESOLUTIONS;
  /** How the arena may show who is winning at each front. */
  protected readonly frontLooks = FRONT_LOOKS.map((id) => ({
    id,
    label: `settings.display.frontLooks.${id}` satisfies TranslationKey,
  }));
  protected readonly vaporizeQualities = VAPORIZE_QUALITIES.map(({ id }) => ({
    id,
    label: `settings.display.vaporizeQualities.${id}` satisfies TranslationKey,
  }));
  protected readonly vaporizeDurations = VAPORIZE_DURATIONS.map(
    ({ id, ms }) => ({
      ms,
      label:
        `settings.display.vaporizeDurations.${id}` satisfies TranslationKey,
    })
  );

  protected pickArena(value: string): void {
    this.settings.set('arena', value === this.ownArena ? null : value);
  }
}
