import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import {
  heatmapGradient,
  LabNumberKey,
  LabState,
  LAYERS,
  SIDE_IDS,
} from '@wolsok/feat-shared-bvh-lab';
import { BvhSettingsStore } from './bvh-settings.store';
import { BvhSliderComponent } from './bvh-slider.component';

/** The image layers right below the picture, with the legend of the chosen one. */
@Component({
  selector: 'feat-lazy-bvh-lab-layers',
  imports: [
    BvhSliderComponent,
    DecimalPipe,
    MatButtonToggleModule,
    MatSlideToggleModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bvh-layers.component.html',
  styleUrl: './bvh-layers.component.scss',
})
export class BvhLayersComponent {
  protected readonly store = inject(BvhSettingsStore);
  protected readonly layers = LAYERS;
  protected readonly gradient = heatmapGradient();

  public readonly state = input.required<LabState | null>();

  /** the deepest tree on show ends the slider */
  protected readonly deepest = computed(() => {
    const sides = this.state()?.sides;
    const depths = SIDE_IDS.map((side) => sides?.[side]?.tree?.depth ?? 0);
    return Math.max(...depths) || Infinity;
  });
  /** the boxes of each side in words, and whether they could be drawn */
  protected readonly boxes = computed(() => {
    const { compare } = this.store.settings();
    const boxes = this.state()?.boxes;
    return SIDE_IDS.flatMap((side) => {
      const shown = boxes?.[side];
      return shown
        ? [
            {
              name: compare ? side.toUpperCase() : null,
              count: shown.count,
              tooMany: shown.words.length === 0,
            },
          ]
        : [];
    });
  });
  protected readonly tooMany = computed(() =>
    this.boxes().some(({ tooMany }) => tooMany)
  );

  protected set(key: LabNumberKey, value: number): void {
    this.store.update({ [key]: value });
  }
}
