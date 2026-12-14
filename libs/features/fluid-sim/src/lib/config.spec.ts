import {
  DEFAULT_FLUID_CONFIG,
  defaultFluidConfig,
  detectFluidDevice,
  FLUID_RANGES,
  FluidNumberKey,
  isLowPowerDevice,
  MAX_PALETTE_COLORS,
  normalizeFluidConfig,
} from './config';

const PHONE = { coarsePointer: true, screenShortSide: 390 };
const DESKTOP = { coarsePointer: false, screenShortSide: 1080 };

describe('fluid configuration', () => {
  it('starts phones lighter than desktops', () => {
    expect(isLowPowerDevice(PHONE)).toBe(true);
    expect(isLowPowerDevice(DESKTOP)).toBe(false);
    expect(
      isLowPowerDevice({ coarsePointer: false, screenShortSide: 600 })
    ).toBe(true);
    expect(defaultFluidConfig(PHONE).dyeResolution).toBeLessThan(
      defaultFluidConfig(DESKTOP).dyeResolution
    );
    expect(defaultFluidConfig(PHONE).maxPixelRatio).toBeLessThan(
      defaultFluidConfig(DESKTOP).maxPixelRatio
    );
  });

  it('reads the device from the window, and a desktop without one', () => {
    const win = {
      matchMedia: (query: string) => ({
        matches: query === '(pointer: coarse)',
      }),
      screen: { width: 390, height: 844 },
    } as unknown as Window;
    expect(detectFluidDevice(win)).toEqual(PHONE);
    expect(detectFluidDevice(null)).toEqual({
      coarsePointer: false,
      screenShortSide: Infinity,
    });
  });

  it('keeps a valid configuration as it is', () => {
    expect(normalizeFluidConfig(DEFAULT_FLUID_CONFIG)).toEqual(
      DEFAULT_FLUID_CONFIG
    );
  });

  it.each([null, undefined, 42, 'config', []])(
    'takes the fallback for %p',
    (value) => {
      expect(normalizeFluidConfig(value)).toEqual(DEFAULT_FLUID_CONFIG);
    }
  );

  it('fills missing settings from the fallback', () => {
    const fallback = defaultFluidConfig(PHONE);
    expect(normalizeFluidConfig({ vorticity: 5 }, fallback)).toEqual({
      ...fallback,
      vorticity: 5,
    });
  });

  it.each(Object.keys(FLUID_RANGES) as FluidNumberKey[])(
    'clamps %s into its range',
    (key) => {
      const range = FLUID_RANGES[key];
      expect(normalizeFluidConfig({ [key]: range.max + 1000 })[key]).toBe(
        range.max
      );
      expect(normalizeFluidConfig({ [key]: range.min - 1000 })[key]).toBe(
        range.min
      );
    }
  );

  it('drops numbers that are no numbers', () => {
    const config = normalizeFluidConfig({
      vorticity: Number.NaN,
      viscosity: '0.5',
      brightness: Infinity,
    });
    expect(config.vorticity).toBe(DEFAULT_FLUID_CONFIG.vorticity);
    expect(config.viscosity).toBe(DEFAULT_FLUID_CONFIG.viscosity);
    expect(config.brightness).toBe(DEFAULT_FLUID_CONFIG.brightness);
  });

  it('rounds the pressure iterations', () => {
    expect(
      normalizeFluidConfig({ pressureIterations: 12.6 }).pressureIterations
    ).toBe(13);
  });

  it('accepts only known choices', () => {
    const config = normalizeFluidConfig({
      colorMode: 'plaid',
      simResolution: 100,
      dyeResolution: 256,
      shading: 'yes',
    });
    expect(config.colorMode).toBe(DEFAULT_FLUID_CONFIG.colorMode);
    expect(config.simResolution).toBe(DEFAULT_FLUID_CONFIG.simResolution);
    expect(config.dyeResolution).toBe(256);
    expect(config.shading).toBe(DEFAULT_FLUID_CONFIG.shading);
  });

  it('keeps only hex colours, at most eight, in the palette', () => {
    const many = Array.from({ length: 12 }, () => '#abcdef');
    expect(
      normalizeFluidConfig({ palette: ['#fff', 'blue', 3, '#000000'] }).palette
    ).toEqual(['#fff', '#000000']);
    expect(normalizeFluidConfig({ palette: many }).palette).toHaveLength(
      MAX_PALETTE_COLORS
    );
    expect(normalizeFluidConfig({ palette: ['nope'] }).palette).toEqual(
      DEFAULT_FLUID_CONFIG.palette
    );
  });

  it('drops unknown settings and a bad background', () => {
    const config = normalizeFluidConfig({ secret: 1, background: 'black' });
    expect(config).not.toHaveProperty('secret');
    expect(config.background).toBe(DEFAULT_FLUID_CONFIG.background);
  });
});
