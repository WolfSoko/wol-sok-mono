import {
  ACCENT_CHOICES,
  COLOR_CHOICES,
  CUSTOM_COLOR,
  FIXED_HUES,
  THEME_ROLES,
  colorValue,
} from './color-choices';

/** the stage's surface (`--mat-sys-surface-container-lowest`) per theme */
const LIGHT_SURFACE = '#ffffff';
/** azure neutral 4, the dark theme's lowest surface */
const DARK_SURFACE = '#0d0e11';
/** WCAG 1.4.11: graphical objects need 3:1 against what they sit on */
const MIN_CONTRAST = 3;

/** WCAG relative luminance of a `#rrggbb` colour */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map(
    (start) => parseInt(hex.slice(start, start + 2), 16) / 255
  );
  const [r, g, b] = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two `#rrggbb` colours */
function contrast(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('colour choices', () => {
  const labels = (choices: readonly { label: string }[]) =>
    choices.map((choice) => choice.label);
  const SHARED = [
    'Primary',
    'Secondary',
    'Tertiary',
    'Error',
    'Blue',
    'Teal',
    'Green',
    'Amber',
    'Orange',
    'Pink',
    'Violet',
    'Custom',
  ];

  it('offers the unset colour, theme roles, fixed hues and Custom for the dots', () => {
    expect(labels(COLOR_CHOICES)).toEqual(['Text', ...SHARED]);
    expect(COLOR_CHOICES[0].value).toBeUndefined();
  });

  it('offers the same for the accent, unset meaning the dots’ colour', () => {
    expect(labels(ACCENT_CHOICES)).toEqual(['Dots', ...SHARED]);
    expect(ACCENT_CHOICES[0].value).toBeUndefined();
  });

  it('gives every choice of a row its own id, Custom last', () => {
    for (const choices of [COLOR_CHOICES, ACCENT_CHOICES]) {
      const ids = choices.map((choice) => choice.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.at(-1)).toBe(CUSTOM_COLOR);
    }
  });

  it.each(THEME_ROLES)('takes the theme role $label from the theme', (role) => {
    expect(colorValue(role)).toMatch(/^var\(--mat-sys-[a-z-]+\)$/);
  });

  describe.each(FIXED_HUES)('the hue $label', (hue) => {
    it('switches with the theme through light-dark()', () => {
      expect(colorValue(hue)).toBe(`light-dark(${hue.light}, ${hue.dark})`);
    });

    it('keeps 3:1 against the stage in the light theme', () => {
      expect(contrast(hue.light, LIGHT_SURFACE)).toBeGreaterThanOrEqual(
        MIN_CONTRAST
      );
    });

    it('keeps 3:1 against the stage in the dark theme', () => {
      expect(contrast(hue.dark, DARK_SURFACE)).toBeGreaterThanOrEqual(
        MIN_CONTRAST
      );
    });
  });
});
