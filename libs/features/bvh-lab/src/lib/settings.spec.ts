import { BUILDER_IDS, BUILDERS } from './builders';
import { heatmapColor, HEATMAP_STOPS } from './heatmap';
import { LAYER_IDS, LAYERS } from './layers';
import { defaultSettings, normalizeSettings } from './settings';

const defaults = defaultSettings();

describe('normalizeSettings', () => {
  it.each([null, 'text', 7, [], {}])('turns %p into the defaults', (value) => {
    expect(normalizeSettings(value, defaults)).toEqual(defaults);
  });

  it('keeps valid values', () => {
    const stored = {
      ...defaults,
      builder: 'hploc',
      harp: false,
      leafLimit: 16,
    };
    expect(normalizeSettings(stored, defaults)).toEqual(stored);
  });

  it('drops unknown choices and keys, and clamps numbers', () => {
    const settings = normalizeSettings(
      { builder: 'magic', blend: 4, maxSteps: NaN, level: 3.4, extra: 1 },
      defaults
    );
    expect(settings).toEqual({ ...defaults, blend: 1, level: 3 });
  });

  it('starts with the small scene on a weak device', () => {
    expect(defaultSettings(true).size).toBe('small');
  });
});

describe('builders and layers', () => {
  it('describes each of them once, in the order of the ids', () => {
    expect(BUILDERS.map(({ id }) => id)).toEqual([...BUILDER_IDS]);
    expect(LAYERS.map(({ id }) => id)).toEqual([...LAYER_IDS]);
  });
});

describe('heatmapColor', () => {
  it('ends at its first and last colour, also beyond the range', () => {
    expect(heatmapColor(-1)).toEqual(HEATMAP_STOPS[0]);
    expect(heatmapColor(7)).toEqual(HEATMAP_STOPS[HEATMAP_STOPS.length - 1]);
  });
});
