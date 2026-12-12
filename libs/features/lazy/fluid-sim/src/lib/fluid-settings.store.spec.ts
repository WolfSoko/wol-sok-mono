import { TestBed } from '@angular/core/testing';
import {
  defaultFluidConfig,
  FLUID_PRESETS,
} from '@wolsok/feat-shared-fluid-sim';
import { KeyValueStorage } from '@wolsok/utils-browser-storage';
import {
  FLUID_DEVICE,
  FLUID_SETTINGS_KEY,
  FLUID_SETTINGS_STORAGE,
  FluidSettingsStore,
} from './fluid-settings.store';

const PHONE = { coarsePointer: true, screenShortSide: 390 };

function memoryStorage(
  initial?: unknown
): KeyValueStorage & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  if (initial !== undefined) {
    entries.set(FLUID_SETTINGS_KEY, JSON.stringify(initial));
  }
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => void entries.set(key, value),
    removeItem: (key) => void entries.delete(key),
  };
}

function setUp(storage = memoryStorage()) {
  TestBed.configureTestingModule({
    providers: [
      FluidSettingsStore,
      { provide: FLUID_SETTINGS_STORAGE, useValue: storage },
      { provide: FLUID_DEVICE, useValue: PHONE },
    ],
  });
  return { store: TestBed.inject(FluidSettingsStore), storage };
}

function stored(
  storage: ReturnType<typeof memoryStorage>
): Record<string, unknown> {
  TestBed.tick();
  return JSON.parse(storage.entries.get(FLUID_SETTINGS_KEY) ?? 'null');
}

describe('FluidSettingsStore', () => {
  it("starts with the device's defaults, the first preset and the automatic backend", () => {
    const { store } = setUp();
    expect(store.config()).toEqual(defaultFluidConfig(PHONE));
    expect(store.presetId()).toBe(FLUID_PRESETS[0].id);
    expect(store.backend()).toBe('auto');
  });

  it('keeps every change in the storage', () => {
    const { store, storage } = setUp();
    store.update({ vorticity: 12 });
    store.setBackend('webgl2');
    expect(stored(storage)).toMatchObject({
      config: { vorticity: 12 },
      backend: 'webgl2',
      presetId: null,
    });
  });

  it('reads stored settings back, normalised', () => {
    const { store } = setUp(
      memoryStorage({
        config: { vorticity: 999, background: '#123456' },
        backend: 'webgpu',
        presetId: 'lava',
      })
    );
    expect(store.config().vorticity).toBe(60);
    expect(store.config().background).toBe('#123456');
    expect(store.config().dyeResolution).toBe(
      defaultFluidConfig(PHONE).dyeResolution
    );
    expect(store.backend()).toBe('webgpu');
    expect(store.presetId()).toBe('lava');
  });

  it.each(['garbage', 42, { backend: 'opengl', presetId: 'nope' }])(
    'falls back for the stored value %p',
    (value) => {
      const { store } = setUp(memoryStorage(value));
      expect(store.backend()).toBe('auto');
      expect(store.config()).toEqual(defaultFluidConfig(PHONE));
    }
  );

  it("applies a preset's look and keeps the quality", () => {
    const { store } = setUp();
    store.update({ dyeResolution: 256 });
    store.applyPreset('neon');
    expect(store.presetId()).toBe('neon');
    expect(store.config().colorMode).toBe('rainbow');
    expect(store.config().dyeResolution).toBe(256);
    store.applyPreset('nope');
    expect(store.presetId()).toBe('neon');
  });

  it('marks the settings custom once one changes', () => {
    const { store } = setUp();
    store.applyPreset('ocean');
    store.update({ brightness: 1.5 });
    expect(store.presetId()).toBeNull();
  });

  it('resets everything', () => {
    const { store } = setUp();
    store.update({ vorticity: 3 });
    store.setBackend('webgpu');
    store.reset();
    expect(store.config()).toEqual(defaultFluidConfig(PHONE));
    expect(store.backend()).toBe('auto');
  });

  it('gives the config as JSON', () => {
    const { store } = setUp();
    expect(JSON.parse(store.configJson())).toEqual(store.config());
  });

  describe('palette', () => {
    it('changes one colour of the palette', () => {
      const { store } = setUp();
      const before = store.config().palette;
      store.setPaletteColor(1, '#123456');
      expect(store.config().palette).toEqual(
        before.map((color, i) => (i === 1 ? '#123456' : color))
      );
    });

    it('adds a white colour and removes one', () => {
      const { store } = setUp();
      const before = store.config().palette;
      store.addPaletteColor();
      expect(store.config().palette).toEqual([...before, '#ffffff']);
      store.removePaletteColor(0);
      expect(store.config().palette).toEqual([...before.slice(1), '#ffffff']);
    });

    it('keeps the last colour', () => {
      const { store } = setUp();
      store.update({ palette: ['#ff0000'] });
      store.removePaletteColor(0);
      expect(store.config().palette).toEqual(['#ff0000']);
    });
  });
});
