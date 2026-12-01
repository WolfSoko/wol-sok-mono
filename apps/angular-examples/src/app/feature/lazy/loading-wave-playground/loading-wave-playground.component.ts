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
import { CUSTOM_SHADER_EXAMPLE } from './custom-shader-example';
import { CUSTOM_PICK, SHADER_CHOICES } from './shader-choices';
import { VARIANT_CYCLE_MS, nextVariant } from './variant-cycle';

/** the options the playground offers; renderer and shader are each stage's own */
export type PlaygroundOptions = Omit<LoadingWaveOptions, 'renderer' | 'shader'>;

interface ColorChoice {
  readonly label: string;
  /** a theme colour; `undefined` leaves the option unset */
  readonly value: string | undefined;
}

/** theme tokens only, so every choice shows in the light and the dark theme */
const THEME_COLORS: readonly ColorChoice[] = [
  { label: 'Primary', value: 'var(--mat-sys-primary)' },
  { label: 'Tertiary', value: 'var(--mat-sys-tertiary)' },
];

/** the dots' colour: unset, the stage's text colour */
const COLOR_CHOICES: readonly ColorChoice[] = [
  { label: 'Text', value: undefined },
  ...THEME_COLORS,
];

/** the accent: unset, the dots' colour */
const ACCENT_CHOICES: readonly ColorChoice[] = [
  { label: 'Dots', value: undefined },
  ...THEME_COLORS,
];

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
  selector: 'app-loading-wave-playground',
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
  ],
})
export class LoadingWavePlaygroundComponent {
  protected readonly colorChoices = COLOR_CHOICES;
  protected readonly accentChoices = ACCENT_CHOICES;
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
  /** what the shader stage draws with: a built-in shader's name or `CUSTOM_PICK` */
  public readonly shaderPick = signal<string>(SHADER_CHOICES[0].name);
  /** whether the built-in shaders take turns by themselves */
  public readonly autoCycle = signal(false);
  /** the custom fragment as typed */
  protected readonly customDraft = signal(CUSTOM_SHADER_EXAMPLE);
  /** the custom fragment the stage draws, set by "Apply" */
  private readonly customFragment = signal(CUSTOM_SHADER_EXAMPLE);

  /** the built-in shader picked; `undefined` for one's own */
  private readonly builtInPick = computed(() =>
    SHADER_CHOICES.find((choice) => choice.name === this.shaderPick())
  );
  private readonly shader = computed<LoadingWaveShader>(() =>
    this.shaderPick() === CUSTOM_PICK
      ? { fragment: this.customFragment() }
      : (this.builtInPick()?.shader ?? rippleShader)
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
  /** how to pass the stage's shader, which JSON cannot hold */
  protected readonly shaderOption = computed(() => {
    const builtIn = this.builtInPick();
    return builtIn == null
      ? // a JSON string is a valid TypeScript string literal, escapes included
        `shader: { fragment: ${JSON.stringify(this.customFragment())} }`
      : `shader: ${builtIn.name} (import { ${builtIn.name} } from '${builtIn.entryPoint}')`;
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

  /**
   * a pick by hand; clicking the picked chip again unselects it in the
   * listbox, which then names no variant: one stays picked, so it is selected
   * again
   */
  protected onVariantChange(change: MatChipListboxChange): void {
    const name: string | undefined = change.value;
    if (name == null) {
      change.source.value = this.shaderPick();
      return;
    }
    this.pickVariant(name);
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
}
