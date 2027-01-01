import {
  computed,
  effect,
  inject,
  Injectable,
  InjectionToken,
  signal,
} from '@angular/core';
import {
  BUILDERS,
  defaultSettings,
  isLowPowerDevice,
  LabSettings,
  LAYERS,
  normalizeSettings,
} from '@wolsok/feat-shared-bvh-lab';
import {
  deviceStorage,
  KeyValueStorage,
  readStoredJson,
  writeStoredJson,
} from '@wolsok/utils-browser-storage';

/** Where the page keeps its settings between visits. */
export const BVH_SETTINGS_KEY = 'bvh-lab.settings';

/** The storage the settings live in; the device's `localStorage` by default. */
export const BVH_SETTINGS_STORAGE = new InjectionToken<
  KeyValueStorage | undefined
>('BVH_SETTINGS_STORAGE', { factory: () => deviceStorage() });

/** Whether the defaults are those for a phone. */
export const LOW_POWER_DEVICE = new InjectionToken<boolean>(
  'LOW_POWER_DEVICE',
  { factory: () => isLowPowerDevice() }
);

/**
 * The page's settings as a signal, kept in the browser and read back through
 * `normalizeSettings`, so no stored value can break the playground.
 */
@Injectable()
export class BvhSettingsStore {
  private readonly storage = inject(BVH_SETTINGS_STORAGE);
  private readonly defaults = defaultSettings(inject(LOW_POWER_DEVICE));
  private readonly state = signal<LabSettings>(
    normalizeSettings(
      readStoredJson(BVH_SETTINGS_KEY, this.storage),
      this.defaults
    )
  );

  public readonly settings = this.state.asReadonly();
  public readonly builder = computed(() =>
    BUILDERS.find(({ id }) => id === this.state().builder)
  );
  public readonly layer = computed(() =>
    LAYERS.find(({ id }) => id === this.state().layer)
  );

  public constructor() {
    effect(() => {
      writeStoredJson(BVH_SETTINGS_KEY, this.state(), this.storage);
    });
  }

  public update(change: Partial<LabSettings>): void {
    this.state.update((settings) =>
      normalizeSettings({ ...settings, ...change }, settings)
    );
  }

  public reset(): void {
    this.state.set(this.defaults);
  }
}
