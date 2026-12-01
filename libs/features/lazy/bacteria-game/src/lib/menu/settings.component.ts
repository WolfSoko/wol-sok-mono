import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSliderModule } from '@angular/material/slider';
import { FRONT_LOOKS } from '@wolsok/feat-bacteria-rendering';
import { StatsConsent } from '../analytics/stats-consent.service';
import { ControlsSettingsComponent } from '../controls/controls-settings.component';
import { FeatureTogglesService } from '../feature-toggles.service';
import { Size } from '../fullscreen';
import { GpuSelfTestService } from '../gpu-choice/gpu-self-test.service';
import { simulationCheckLines } from '../gpu-choice/simulation-check';
import { SimulationOverrideService } from '../gpu-choice/simulation-override.service';
import {
  arenaLockText,
  levelNameText,
  LEVELS,
  type Ruleset,
  SCREEN_RESOLUTIONS,
  SIM_RESOLUTIONS,
  Language,
  LANGUAGES,
} from '@wolsok/feat-shared-bacteria-engine';
import { GameTextPipe } from '../i18n/game-text.pipe';
import { I18nService } from '../i18n/i18n.service';
import { TranslatePipe } from '../i18n/translate.pipe';
import { TranslationKey } from '../i18n/game-texts';
import { GameSettingsService, MAX_VOLUME } from '../settings.service';
import { onGameSite } from '../support/game-support';
import { GlDebugService } from '../gl-debug/gl-debug.service';
import { VAPORIZE_DURATIONS, VAPORIZE_QUALITIES } from '../vaporize-effect';
import { ScreenHeaderComponent } from './kit/screen-header.component';

/**
 * The settings screen: how the arena is drawn and vaporized, whether the
 * intro film opens the game, sound, music and effects with their volumes,
 * vibration, the controls, the browser's fullscreen and the language - the
 * colony's colours and skin have the My Colony screen.
 * What only the game service keeps - resolutions, the vaporize effect,
 * frame rate, the music switch and the volumes - it sets right there; what
 * the game answers with a sound or a buzz of its own - the sound, effects
 * and vibration switches, fullscreen - it reports.
 */
@Component({
  selector: 'feat-lazy-bac-game-settings',
  imports: [
    ControlsSettingsComponent,
    GameTextPipe,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatSliderModule,
    ScreenHeaderComponent,
    TranslatePipe,
  ],
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsComponent {
  protected readonly settings = inject(GameSettingsService);
  /** The owner's switch for the GL diagnostic - see `GlDebugService`. */
  protected readonly glDebug = inject(GlDebugService);
  /**
   * True where the intro film opens the game - its own site: inside the
   * showcase its switch is left out.
   */
  protected readonly opensWithFilm = onGameSite();
  /** The usage statistics' switch, only where the game measures. */
  protected readonly stats = inject(StatsConsent);
  private readonly i18n = inject(I18nService);
  private readonly gpuSelfTest = inject(GpuSelfTestService);
  private readonly simulationOverride = inject(SimulationOverrideService);
  private readonly featureToggles = inject(FeatureTogglesService).toggles;

  /** True while a match is on: the resolutions wait for the next. */
  public readonly locked = input(false);
  /** The arena in cells at the chosen simulation resolution. */
  public readonly arenaSize = input.required<Size>();
  public readonly nativeFullscreenSupported = input(false);
  public readonly nativeFullscreen = input(false);
  /** False where the device cannot vibrate: the switch is left out then. */
  public readonly vibrationSupported = input(false);
  /** Names where the way back leads - the menu unless told otherwise. */
  public readonly backLabel = input<string | null>(null);
  /** Why each level's arena is still locked, by level id. */
  public readonly arenaLocks = input<Readonly<Record<string, string>>>({});
  /** The arena every level is drawn in, null for each its own. */
  public readonly activeArena = input<string | null>(null);

  public readonly soundChange = output<boolean>();
  public readonly effectsChange = output<boolean>();
  /** The effects slider moved - for a tick at the new volume. */
  public readonly effectsVolumePreview = output<void>();
  public readonly vibrationChange = output<boolean>();
  public readonly nativeFullscreenChange = output<boolean>();
  public readonly back = output<void>();

  /** The levels for the arena picker, each with why its arena is locked. */
  protected readonly levels = LEVELS.map((level) => ({
    id: level.id,
    name: levelNameText(level),
    lock: arenaLockText(level.id),
  }));
  protected readonly maxVolume = MAX_VOLUME;
  /** The select's value for each level in its own arena - Material reads null as none chosen. */
  protected readonly ownArena = 'own';

  protected pickArena(value: string): void {
    this.settings.set('arena', value === this.ownArena ? null : value);
  }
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

  /** The language picker's value for following the browser. */
  protected readonly automatic = 'auto' as const;
  protected readonly languages = LANGUAGES;
  protected readonly languageChoice = computed(
    () => this.settings.value('language') ?? this.automatic
  );

  /**
   * The simulation check (ADR 0015): the ruleset local matches play and what
   * the GPU self-test found - null while the owner has the deterministic
   * simulation off and this device is not opted in (`?sim=gpu-int`).
   */
  protected readonly simulationCheck = computed(() =>
    this.featureToggles().deterministicSimulation ||
    this.simulationOverride.override() === 'gpu-int'
      ? simulationCheckLines(
          this.gpuSelfTest.result(),
          this.simulationOverride.override()
        )
      : null
  );

  /** The simulation the player picked: Auto, or a ruleset. */
  protected readonly simulationPick = computed(
    () => this.simulationOverride.override() ?? 'auto'
  );
  protected readonly simulationOptions = [
    { value: 'auto', label: 'settings.simulation.auto' },
    { value: 'gpu-int', label: 'settings.simulation.gpu' },
    { value: 'cpu', label: 'settings.simulation.cpuChoice' },
  ] as const;

  protected pickSimulation(value: Ruleset | 'auto'): void {
    this.simulationOverride.choose(value === 'auto' ? null : value);
  }

  protected pickLanguage(value: Language | 'auto'): void {
    this.settings.set('language', value === this.automatic ? null : value);
  }

  /** The slider's label: a volume as a percentage, for the locale. */
  protected readonly percent = computed(() => {
    const percent = new Intl.NumberFormat(this.i18n.locale(), {
      style: 'percent',
    });
    return (volume: number): string => percent.format(volume / 100);
  });
}
