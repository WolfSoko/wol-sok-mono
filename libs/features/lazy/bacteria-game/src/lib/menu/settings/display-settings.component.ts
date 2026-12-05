import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { FRONT_LOOKS } from '@wolsok/feat-bacteria-rendering';
import {
  SCREEN_RESOLUTIONS,
  SIM_RESOLUTIONS,
} from '@wolsok/feat-shared-bacteria-engine';
import { Size } from '../../fullscreen';
import { TranslationKey } from '../../i18n/game-texts';
import { TranslatePipe } from '../../i18n/translate.pipe';
import { GameSettingsService } from '../../settings.service';
import { onGameSite } from '../../support/game-support';
import { VAPORIZE_DURATIONS, VAPORIZE_QUALITIES } from '../../vaporize-effect';

/**
 * Settings -> Display: how finely the war is simulated and drawn, how the
 * arena turns to dust, how the fronts show who is winning, the dish's
 * ambience, the adaptive sharpness and whether the intro film opens the
 * game.
 */
@Component({
  selector: 'feat-lazy-bac-game-display-settings',
  imports: [MatButtonToggleModule, MatSlideToggleModule, TranslatePipe],
  templateUrl: './display-settings.component.html',
  styleUrl: './settings-page.scss',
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
}
