import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import {
  heatmapGradient,
  LabNumberKey,
  LAYERS,
} from '@wolsok/feat-shared-bvh-lab';
import { BvhSettingsStore } from './bvh-settings.store';
import { BvhSliderComponent } from './bvh-slider.component';

/** The image layers right below the picture, with the legend of the chosen one. */
@Component({
  selector: 'feat-lazy-bvh-lab-layers',
  imports: [BvhSliderComponent, MatButtonToggleModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bvh-layers.component.html',
  styleUrl: './bvh-layers.component.scss',
})
export class BvhLayersComponent {
  protected readonly store = inject(BvhSettingsStore);
  protected readonly layers = LAYERS;
  protected readonly gradient = heatmapGradient();

  protected set(key: LabNumberKey, value: number): void {
    this.store.update({ [key]: value });
  }
}
