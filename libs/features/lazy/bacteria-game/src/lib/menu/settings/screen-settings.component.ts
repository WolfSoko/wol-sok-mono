import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { type Ruleset } from '@wolsok/feat-shared-bacteria-engine';
import { FeatureTogglesService } from '../../feature-toggles.service';
import { GlDebugService } from '../../gl-debug/gl-debug.service';
import { GpuSelfTestService } from '../../gpu-choice/gpu-self-test.service';
import { simulationCheckLines } from '../../gpu-choice/simulation-check';
import { SimulationOverrideService } from '../../gpu-choice/simulation-override.service';
import { TranslatePipe } from '../../i18n/translate.pipe';
import { GameSettingsService } from '../../settings.service';

/**
 * Settings -> Screen: the frame rate badge, the owner's GL diagnostic, the
 * simulation this device plays with the self-test's verdict, and the
 * browser's fullscreen, which it reports.
 */
@Component({
  selector: 'feat-lazy-bac-game-screen-settings',
  imports: [MatButtonToggleModule, MatSlideToggleModule, TranslatePipe],
  templateUrl: './screen-settings.component.html',
  styleUrls: ['./settings-page.scss', './screen-settings.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScreenSettingsComponent {
  protected readonly settings = inject(GameSettingsService);
  /** The owner's switch for the GL diagnostic - see `GlDebugService`. */
  protected readonly glDebug = inject(GlDebugService);
  private readonly gpuSelfTest = inject(GpuSelfTestService);
  private readonly simulationOverride = inject(SimulationOverrideService);
  private readonly featureToggles = inject(FeatureTogglesService).toggles;

  public readonly nativeFullscreenSupported = input(false);
  public readonly nativeFullscreen = input(false);

  public readonly nativeFullscreenChange = output<boolean>();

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
}
