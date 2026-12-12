import { defaultFluidConfig, normalizeFluidConfig } from './config';
import { applyFluidPreset, FLUID_PRESETS, findFluidPreset } from './presets';

describe('presets', () => {
  it('has unique ids and names, Ink first', () => {
    expect(new Set(FLUID_PRESETS.map((preset) => preset.id)).size).toBe(
      FLUID_PRESETS.length
    );
    expect(new Set(FLUID_PRESETS.map((preset) => preset.name)).size).toBe(
      FLUID_PRESETS.length
    );
    expect(FLUID_PRESETS[0].id).toBe('ink');
  });

  it.each(FLUID_PRESETS.map((preset) => [preset.name, preset] as const))(
    '%s is a valid look',
    (_name, preset) => {
      const config = applyFluidPreset(
        defaultFluidConfig({ coarsePointer: false, screenShortSide: 1080 }),
        preset
      );
      expect(normalizeFluidConfig(config)).toEqual(config);
    }
  );

  it("keeps the device's quality", () => {
    const phone = defaultFluidConfig({
      coarsePointer: true,
      screenShortSide: 390,
    });
    const lava = findFluidPreset('lava');
    expect(lava).toBeDefined();
    const config = applyFluidPreset({ ...phone, dyeResolution: 256 }, lava!);
    expect(config.dyeResolution).toBe(256);
    expect(config.maxPixelRatio).toBe(phone.maxPixelRatio);
    expect(config.viscosity).toBe(lava!.look.viscosity);
  });

  it('finds no unknown preset', () => {
    expect(findFluidPreset('nope')).toBeUndefined();
  });
});
