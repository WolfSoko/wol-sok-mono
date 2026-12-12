import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatChipListboxChange, MatChipsModule } from '@angular/material/chips';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import {
  backendLabel,
  DYE_RESOLUTIONS,
  FLUID_BACKEND_PREFERENCES,
  FLUID_COLOR_MODES,
  FLUID_PRESETS,
  FluidBackendPreference,
  FluidColorMode,
  FluidConfig,
  FluidDyeResolution,
  FluidSimResolution,
  MAX_PALETTE_COLORS,
  SIM_RESOLUTIONS,
} from '@wolsok/feat-shared-fluid-sim';
import {
  COLOR_SLIDERS,
  FLUID_SLIDERS,
  INTERACTION_SLIDERS,
  QUALITY_SLIDERS,
  SliderControl,
} from './fluid-controls';
import { FluidSettingsStore } from './fluid-settings.store';
import { FluidSliderComponent } from './fluid-slider.component';

const COLOR_MODE_LABELS: Readonly<Record<FluidColorMode, string>> = {
  palette: 'Palette',
  rainbow: 'Rainbow',
  single: 'Single',
};

/** A new palette colour, before the visitor picks one. */
const NEW_PALETTE_COLOR = '#ffffff';

/** Every setting of the fluid, grouped in panels; changes apply live. */
@Component({
  selector: 'feat-lazy-fluid-sim-controls',
  imports: [
    FluidSliderComponent,
    MatButtonModule,
    MatButtonToggleModule,
    MatChipsModule,
    MatExpansionModule,
    MatIconModule,
    MatSlideToggleModule,
  ],
  templateUrl: './fluid-controls.component.html',
  styleUrl: './fluid-controls.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FluidControlsComponent {
  protected readonly store = inject(FluidSettingsStore);
  protected readonly config = this.store.config;

  protected readonly presets = FLUID_PRESETS;
  protected readonly colorModes = FLUID_COLOR_MODES.map((mode) => ({
    mode,
    label: COLOR_MODE_LABELS[mode],
  }));
  protected readonly backends = FLUID_BACKEND_PREFERENCES.map((backend) => ({
    backend,
    label: backend === 'auto' ? 'Auto' : backendLabel(backend),
  }));
  protected readonly simResolutions = SIM_RESOLUTIONS;
  protected readonly dyeResolutions = DYE_RESOLUTIONS;
  protected readonly maxPaletteColors = MAX_PALETTE_COLORS;
  protected readonly colorSliders = COLOR_SLIDERS;
  protected readonly fluidSliders = FLUID_SLIDERS;
  protected readonly interactionSliders = INTERACTION_SLIDERS;
  protected readonly qualitySliders = QUALITY_SLIDERS;

  protected valueOf(control: SliderControl): number {
    return this.config()[control.key];
  }

  protected setNumber(control: SliderControl, value: number): void {
    this.store.update({ [control.key]: value });
  }

  protected update(change: Partial<FluidConfig>): void {
    this.store.update(change);
  }

  protected pickPreset(change: MatChipListboxChange): void {
    if (typeof change.value === 'string') {
      this.store.applyPreset(change.value);
    }
  }

  protected setColorMode(mode: FluidColorMode): void {
    this.store.update({ colorMode: mode });
  }

  protected setBackend(backend: FluidBackendPreference): void {
    this.store.setBackend(backend);
  }

  protected setSimResolution(resolution: FluidSimResolution): void {
    this.store.update({ simResolution: resolution });
  }

  protected setDyeResolution(resolution: FluidDyeResolution): void {
    this.store.update({ dyeResolution: resolution });
  }

  protected setPaletteColor(index: number, color: string): void {
    this.store.update({
      palette: this.config().palette.map((current, i) =>
        i === index ? color : current
      ),
    });
  }

  protected addPaletteColor(): void {
    this.store.update({
      palette: [...this.config().palette, NEW_PALETTE_COLOR],
    });
  }

  protected removePaletteColor(index: number): void {
    this.store.update({
      palette: this.config().palette.filter((_, i) => i !== index),
    });
  }
}
