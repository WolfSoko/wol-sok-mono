/** a colour of the theme, by its Material system role */
export interface ThemeRole {
  readonly kind: 'role';
  readonly id: string;
  readonly label: string;
  /** the `--mat-sys-<role>` token */
  readonly role: string;
}

/**
 * a fixed hue: a deeper shade for the light theme, a lighter one for the
 * dark theme, so it stays readable on the stage in both
 */
export interface FixedHue {
  readonly kind: 'hue';
  readonly id: string;
  readonly label: string;
  /** `#rrggbb` on the light theme's surface */
  readonly light: string;
  /** `#rrggbb` on the dark theme's surface */
  readonly dark: string;
}

/** a colour the playground offers ready-made */
export type PresetColor = ThemeRole | FixedHue;

/** a chip of a colour row */
export interface ColorChoice {
  readonly id: string;
  readonly label: string;
  /**
   * the CSS colour the chip sets; `undefined` leaves the option unset, and
   * for `CUSTOM_COLOR` the row's colour input gives it
   */
  readonly value: string | undefined;
}

/** the id of the chip that leaves the option unset */
export const UNSET_COLOR = 'unset';

/** the id of the chip that takes its colour from the row's colour input */
export const CUSTOM_COLOR = 'custom';

/** what the colour inputs start with: two hues that differ from each other */
export const CUSTOM_START_COLOR = '#ff4081';
export const CUSTOM_START_ACCENT = '#00bcd4';

export const THEME_ROLES: readonly ThemeRole[] = [
  { kind: 'role', id: 'primary', label: 'Primary', role: 'primary' },
  { kind: 'role', id: 'secondary', label: 'Secondary', role: 'secondary' },
  { kind: 'role', id: 'tertiary', label: 'Tertiary', role: 'tertiary' },
  { kind: 'role', id: 'error', label: 'Error', role: 'error' },
];

/** each keeps at least 3:1 on the stage in its theme (see the spec) */
export const FIXED_HUES: readonly FixedHue[] = [
  { kind: 'hue', id: 'blue', label: 'Blue', light: '#1565c0', dark: '#64b5f6' },
  { kind: 'hue', id: 'teal', label: 'Teal', light: '#00796b', dark: '#4db6ac' },
  {
    kind: 'hue',
    id: 'green',
    label: 'Green',
    light: '#2e7d32',
    dark: '#81c784',
  },
  {
    kind: 'hue',
    id: 'amber',
    label: 'Amber',
    light: '#a65c00',
    dark: '#ffca28',
  },
  {
    kind: 'hue',
    id: 'orange',
    label: 'Orange',
    light: '#d84315',
    dark: '#ffb74d',
  },
  { kind: 'hue', id: 'pink', label: 'Pink', light: '#c2185b', dark: '#f48fb1' },
  {
    kind: 'hue',
    id: 'violet',
    label: 'Violet',
    light: '#7b1fa2',
    dark: '#ce93d8',
  },
];

/** the CSS colour of a preset, as the options take and show it */
export function colorValue(preset: PresetColor): string {
  return preset.kind === 'role'
    ? `var(--mat-sys-${preset.role})`
    : `light-dark(${preset.light}, ${preset.dark})`;
}

/** a row's chips: its unset choice, the presets, then Custom */
function colorRow(unsetLabel: string): readonly ColorChoice[] {
  return [
    { id: UNSET_COLOR, label: unsetLabel, value: undefined },
    ...[...THEME_ROLES, ...FIXED_HUES].map((preset) => ({
      id: preset.id,
      label: preset.label,
      value: colorValue(preset),
    })),
    { id: CUSTOM_COLOR, label: 'Custom', value: undefined },
  ];
}

/** the dots' colour: unset, the stage's text colour */
export const COLOR_CHOICES = colorRow('Text');

/** the accent: unset, the dots' colour */
export const ACCENT_CHOICES = colorRow('Dots');
