import {
  computed,
  effect,
  inject,
  Injectable,
  InjectionToken,
  signal,
} from '@angular/core';
import {
  applyFluidPreset,
  defaultFluidConfig,
  detectFluidDevice,
  FLUID_BACKEND_PREFERENCES,
  FLUID_PRESETS,
  FluidBackendPreference,
  FluidConfig,
  FluidDevice,
  findFluidPreset,
  normalizeFluidConfig,
} from '@wolsok/feat-shared-fluid-sim';
import {
  deviceStorage,
  KeyValueStorage,
  readStoredJson,
  writeStoredJson,
} from '@wolsok/utils-browser-storage';

/** A new palette colour, before the visitor picks one. */
const NEW_PALETTE_COLOR = '#ffffff';

/** Where the page keeps its settings between visits. */
export const FLUID_SETTINGS_KEY = 'fluid-sim.settings';

/** The storage the settings live in; the device's `localStorage` by default. */
export const FLUID_SETTINGS_STORAGE = new InjectionToken<
  KeyValueStorage | undefined
>('FLUID_SETTINGS_STORAGE', { factory: () => deviceStorage() });

/** The device the defaults are chosen for. */
export const FLUID_DEVICE = new InjectionToken<FluidDevice>('FLUID_DEVICE', {
  factory: () => detectFluidDevice(),
});

/** What the page remembers. */
export interface FluidSettings {
  readonly config: FluidConfig;
  readonly backend: FluidBackendPreference;
  /** the preset the settings came from, null once one was changed */
  readonly presetId: string | null;
}

/**
 * The page's settings as signals, kept in the browser and read back
 * through `normalizeFluidConfig`, so a stored value of an older version or
 * a hand-edited one can never break the simulation.
 */
@Injectable()
export class FluidSettingsStore {
  private readonly storage = inject(FLUID_SETTINGS_STORAGE);
  private readonly defaults = defaultFluidConfig(inject(FLUID_DEVICE));
  private readonly settings = signal<FluidSettings>(this.load());

  public readonly config = computed(() => this.settings().config);
  public readonly backend = computed(() => this.settings().backend);
  public readonly presetId = computed(() => this.settings().presetId);

  public constructor() {
    effect(() => {
      writeStoredJson(FLUID_SETTINGS_KEY, this.settings(), this.storage);
    });
  }

  public update(change: Partial<FluidConfig>): void {
    this.settings.update((settings) => ({
      ...settings,
      config: normalizeFluidConfig(
        { ...settings.config, ...change },
        settings.config
      ),
      presetId: null,
    }));
  }

  /** Sets one colour of the palette. */
  public setPaletteColor(index: number, color: string): void {
    this.update({
      palette: this.config().palette.map((current, i) =>
        i === index ? color : current
      ),
    });
  }

  /** Adds a white colour for the visitor to pick; at most `MAX_PALETTE_COLORS`. */
  public addPaletteColor(): void {
    this.update({ palette: [...this.config().palette, NEW_PALETTE_COLOR] });
  }

  /** Removes a colour; an empty palette is refused, so the last one stays. */
  public removePaletteColor(index: number): void {
    this.update({
      palette: this.config().palette.filter((_, i) => i !== index),
    });
  }

  /** Takes the look of a preset; the quality settings stay. */
  public applyPreset(id: string): void {
    const preset = findFluidPreset(id);
    if (!preset) {
      return;
    }
    this.settings.update((settings) => ({
      ...settings,
      config: applyFluidPreset(settings.config, preset),
      presetId: preset.id,
    }));
  }

  public setBackend(backend: FluidBackendPreference): void {
    this.settings.update((settings) => ({ ...settings, backend }));
  }

  /** Back to the device's defaults, the first preset and the automatic backend. */
  public reset(): void {
    this.settings.set(this.initial());
  }

  /** The settings as JSON, for another app to take over. */
  public configJson(): string {
    return JSON.stringify(this.config(), null, 2);
  }

  private load(): FluidSettings {
    const stored = readStoredJson(FLUID_SETTINGS_KEY, this.storage);
    if (typeof stored !== 'object' || stored === null) {
      return this.initial();
    }
    const { config, backend, presetId } = stored as Partial<
      Record<keyof FluidSettings, unknown>
    >;
    return {
      config: normalizeFluidConfig(config, this.defaults),
      backend: FLUID_BACKEND_PREFERENCES.includes(
        backend as FluidBackendPreference
      )
        ? (backend as FluidBackendPreference)
        : 'auto',
      presetId:
        typeof presetId === 'string' && findFluidPreset(presetId)
          ? presetId
          : null,
    };
  }

  private initial(): FluidSettings {
    return {
      config: applyFluidPreset(this.defaults, FLUID_PRESETS[0]),
      backend: 'auto',
      presetId: FLUID_PRESETS[0].id,
    };
  }
}
