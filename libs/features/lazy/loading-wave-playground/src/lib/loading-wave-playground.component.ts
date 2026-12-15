import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatChipListboxChange, MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSliderModule } from '@angular/material/slider';
import {
  DEFAULT_LOADING_WAVE_OPTIONS,
  LoadingWaveDirective,
  LoadingWaveOptions,
  LoadingWaveShader,
  LoadingWaveSpinnerComponent,
  rippleShader,
} from '@wolsok/loading-wave';
import { CodeEditorComponent } from '@wolsok/ui-kit/code-editor';
import {
  ACCENT_CHOICES,
  COLOR_CHOICES,
  CUSTOM_START_ACCENT,
  CUSTOM_START_COLOR,
} from './color-choices';
import { CUSTOM_SHADER_EXAMPLE } from './custom-shader-example';
import { keepPicked } from './keep-picked';
import { CUSTOM_PICK, SHADER_CHOICES } from './shader-choices';
import { VARIANT_CYCLE_MS, nextVariant } from './variant-cycle';
import { WaveColorPickerComponent } from './wave-color-picker.component';

/** the options the playground offers; renderer and shader are each stage's own */
export type PlaygroundOptions = Omit<LoadingWaveOptions, 'renderer' | 'shader'>;

interface AutoscaleChoice {
  readonly label: string;
  readonly value: NonNullable<LoadingWaveOptions['autoscale']>;
}

/** the grid on small hosts: finer, as set, or at half the set size everywhere */
const AUTOSCALE_CHOICES: readonly AutoscaleChoice[] = [
  { label: 'auto', value: true },
  { label: 'off', value: false },
  { label: '½', value: 0.5 },
];

/** a spinner's motion: the ripple (its default) or a turning front */
type SpinnerMotion = Extract<LoadingWaveOptions['origin'], 'center' | 'rotate'>;

/** the spinners shown, by diameter in CSS pixels */
const SPINNER_DIAMETERS = [24, 40, 64] as const;

/** how tall the custom shader's editor opens, in lines */
const EDITOR_LINES = 30;

/** try every option of @wolsok/loading-wave on the GPU and on a 2D canvas side by side */
@Component({
  selector: 'feat-lazy-loading-wave-playground-page',
  templateUrl: './loading-wave-playground.component.html',
  styleUrls: ['./loading-wave-playground.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LoadingWaveDirective,
    LoadingWaveSpinnerComponent,
    MatButtonModule,
    MatButtonToggleModule,
    CodeEditorComponent,
    MatCardModule,
    MatChipsModule,
    MatFormFieldModule,
    MatIconModule,
    MatSlideToggleModule,
    MatSliderModule,
    WaveColorPickerComponent,
  ],
})
export class LoadingWavePlaygroundComponent {
  protected readonly colorChoices = COLOR_CHOICES;
  protected readonly accentChoices = ACCENT_CHOICES;
  protected readonly customStartColor = CUSTOM_START_COLOR;
  protected readonly customStartAccent = CUSTOM_START_ACCENT;
  protected readonly shaderChoices = SHADER_CHOICES;
  protected readonly customPick = CUSTOM_PICK;
  protected readonly autoscaleChoices = AUTOSCALE_CHOICES;
  protected readonly editorLines = EDITOR_LINES;
  protected readonly spinnerDiameters = SPINNER_DIAMETERS;
  public readonly loading = signal(true);
  public readonly options = signal<PlaygroundOptions>({
    afterLoading: DEFAULT_LOADING_WAVE_OPTIONS.afterLoading,
    dotSpacing: DEFAULT_LOADING_WAVE_OPTIONS.dotSpacing,
    dotSize: DEFAULT_LOADING_WAVE_OPTIONS.dotSize,
    sweepMs: DEFAULT_LOADING_WAVE_OPTIONS.sweepMs,
    autoscale: DEFAULT_LOADING_WAVE_OPTIONS.autoscale,
    origin: DEFAULT_LOADING_WAVE_OPTIONS.origin,
    frontRoundness: DEFAULT_LOADING_WAVE_OPTIONS.frontRoundness,
    color: undefined,
    accentColor: undefined,
  });
  /** what the shader stage draws with: a listed variant's name or `CUSTOM_PICK` */
  public readonly shaderPick = signal<string>(SHADER_CHOICES[0].name);
  /** whether the listed variants take turns by themselves */
  public readonly autoCycle = signal(false);
  /** the custom fragment as typed */
  protected readonly customDraft = signal(CUSTOM_SHADER_EXAMPLE);
  /** the custom fragment the stage draws, set by "Apply" */
  private readonly customFragment = signal(CUSTOM_SHADER_EXAMPLE);

  /** the listed variant picked; `undefined` for one's own */
  private readonly pickedChoice = computed(() =>
    SHADER_CHOICES.find((choice) => choice.name === this.shaderPick())
  );
  /** an example picked, which "Edit in Custom" opens in the editor */
  protected readonly pickedExample = computed(() => {
    const choice = this.pickedChoice();
    return choice != null && choice.entryPoint == null ? choice : undefined;
  });
  private readonly shader = computed<LoadingWaveShader>(() =>
    this.shaderPick() === CUSTOM_PICK
      ? { fragment: this.customFragment() }
      : (this.pickedChoice()?.shader ?? rippleShader)
  );
  protected readonly gpuOptions = computed<LoadingWaveOptions>(() => ({
    ...this.options(),
    renderer: 'webgl',
    shader: this.shader(),
  }));
  protected readonly canvasOptions = computed<LoadingWaveOptions>(() => ({
    ...this.options(),
    renderer: 'canvas',
  }));
  /**
   * the small elements draw with the stage's shader where the page's GPU
   * budget allows, else on a 2D canvas
   */
  protected readonly smallOptions = computed<LoadingWaveOptions>(() => ({
    ...this.options(),
    renderer: 'auto',
    shader: this.shader(),
  }));
  /** how the spinners move: a ripple from the middle or a turning front */
  public readonly spinnerMotion = signal<SpinnerMotion>('center');
  /** the small elements' options, with the spinners' own motion */
  protected readonly spinnerOptions = computed<Partial<LoadingWaveOptions>>(
    () => ({ ...this.smallOptions(), origin: this.spinnerMotion() })
  );
  /** shown to copy into provideLoadingWave or [wsLoadingWaveOptions] */
  protected readonly optionsJson = computed(() =>
    JSON.stringify(this.options(), null, 2)
  );
  /**
   * how to pass the stage's shader, which JSON cannot hold: a built-in one
   * by its import, an example or one's own by its fragment
   */
  protected readonly shaderOption = computed(() => {
    const choice = this.pickedChoice();
    if (choice?.entryPoint != null) {
      return `shader: ${choice.name} (import { ${choice.name} } from '${choice.entryPoint}')`;
    }
    // a JSON string is a valid TypeScript string literal, escapes included
    return `shader: { fragment: ${JSON.stringify(this.shader().fragment)} }`;
  });

  public constructor() {
    // every pick, by hand or by the cycle, shows for a full interval
    effect((onCleanup) => {
      if (!this.autoCycle()) {
        return;
      }
      const current = this.shaderPick();
      const timer = setTimeout(
        () => this.shaderPick.set(nextVariant(current)),
        VARIANT_CYCLE_MS
      );
      onCleanup(() => clearTimeout(timer));
    });
  }

  /** a pick by hand; one variant always stays picked */
  protected onVariantChange(change: MatChipListboxChange): void {
    const name = keepPicked(change, this.shaderPick());
    if (name != null) {
      this.pickVariant(name);
    }
  }

  /** the custom fragment stops the cycle, so its editor stays */
  private pickVariant(name: string): void {
    this.shaderPick.set(name);
    if (name === CUSTOM_PICK) {
      this.autoCycle.set(false);
    }
  }

  protected setOption<K extends keyof PlaygroundOptions>(
    key: K,
    value: PlaygroundOptions[K]
  ): void {
    this.options.update((options) => ({ ...options, [key]: value }));
  }

  protected applyCustomFragment(): void {
    this.customFragment.set(this.customDraft());
  }

  /** the picked example, as a start for one's own shader in the editor */
  protected editExample(): void {
    const example = this.pickedExample();
    if (example == null) {
      return;
    }
    this.customDraft.set(example.shader.fragment);
    this.applyCustomFragment();
    this.pickVariant(CUSTOM_PICK);
  }
}
