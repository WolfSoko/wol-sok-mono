import { DEFAULT_FLUID_CONFIG } from './config';
import { dyeColor, splatRadius, toSplat } from './splats';

describe('splats', () => {
  it('scales the push by the force, equally on wide and tall canvases', () => {
    const config = { ...DEFAULT_FLUID_CONFIG, splatForce: 1000 };
    const request = { x: 0.5, y: 0.5, dx: 0.01, dy: 0.02, colorSeed: 0 };
    expect(toSplat(request, config, 1, 0)).toMatchObject({
      x: 0.5,
      y: 0.5,
      dx: 10,
      dy: 20,
    });
    expect(toSplat(request, config, 2, 0)).toMatchObject({ dx: 10, dy: 10 });
    expect(toSplat(request, config, 0.5, 0)).toMatchObject({ dx: 5, dy: 20 });
  });

  it('grows the radius with a wide aspect only', () => {
    expect(splatRadius(0.5, 1)).toBeCloseTo(0.005);
    expect(splatRadius(0.5, 2)).toBeCloseTo(0.01);
    expect(splatRadius(0.5, 0.5)).toBeCloseTo(0.005);
  });

  it('takes the first colour in single mode', () => {
    const config = {
      ...DEFAULT_FLUID_CONFIG,
      colorMode: 'single' as const,
      palette: ['#ff0000', '#00ff00'],
    };
    expect(dyeColor(config, 0.7)).toEqual([0.4, 0, 0]);
  });

  it('walks the palette in palette mode and the hues in rainbow mode', () => {
    const palette = {
      ...DEFAULT_FLUID_CONFIG,
      colorMode: 'palette' as const,
      palette: ['#ff0000', '#0000ff'],
    };
    expect(dyeColor(palette, 0.5)).toEqual([0, 0, 0.4]);
    const rainbow = { ...DEFAULT_FLUID_CONFIG, colorMode: 'rainbow' as const };
    expect(dyeColor(rainbow, 1 / 3)).toEqual([0, 0.4, 0]);
  });

  it('moves the colour on with time at the cycle speed', () => {
    const config = {
      ...DEFAULT_FLUID_CONFIG,
      colorMode: 'rainbow' as const,
      colorCycleSpeed: 1,
    };
    const request = { x: 0, y: 0, dx: 0, dy: 0, colorSeed: 0 };
    expect(toSplat(request, config, 1, 0).color).not.toEqual(
      toSplat(request, config, 1, 1).color
    );
    const still = { ...config, colorCycleSpeed: 0 };
    expect(toSplat(request, still, 1, 0).color).toEqual(
      toSplat(request, still, 1, 1).color
    );
  });
});
