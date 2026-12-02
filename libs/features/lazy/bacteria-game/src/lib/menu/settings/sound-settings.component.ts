import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSliderModule } from '@angular/material/slider';
import { I18nService } from '../../i18n/i18n.service';
import { TranslatePipe } from '../../i18n/translate.pipe';
import { GameSettingsService, MAX_VOLUME } from '../../settings.service';

/**
 * Settings -> Sound: sound, music and effects with their volumes, and
 * vibration where the device can. The music switch and the volumes it
 * sets itself; what the game answers with a sound or a buzz of its own -
 * the sound, effects and vibration switches - it reports.
 */
@Component({
  selector: 'feat-lazy-bac-game-sound-settings',
  imports: [MatSlideToggleModule, MatSliderModule, TranslatePipe],
  templateUrl: './sound-settings.component.html',
  styleUrls: ['./settings-page.scss', './sound-settings.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SoundSettingsComponent {
  protected readonly settings = inject(GameSettingsService);
  private readonly i18n = inject(I18nService);

  /** False where the device cannot vibrate: the switch is left out then. */
  public readonly vibrationSupported = input(false);

  public readonly soundChange = output<boolean>();
  public readonly effectsChange = output<boolean>();
  /** The effects slider moved - for a tick at the new volume. */
  public readonly effectsVolumePreview = output<void>();
  public readonly vibrationChange = output<boolean>();

  protected readonly maxVolume = MAX_VOLUME;

  /** The slider's label: a volume as a percentage, for the locale. */
  protected readonly percent = computed(() => {
    const percent = new Intl.NumberFormat(this.i18n.locale(), {
      style: 'percent',
    });
    return (volume: number): string => percent.format(volume / 100);
  });
}
