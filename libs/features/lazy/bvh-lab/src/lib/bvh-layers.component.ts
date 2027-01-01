import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import {
  heatmapGradient,
  LabNumberKey,
  LabState,
  LayerId,
  LAYERS,
  SIDE_IDS,
  SideId,
} from '@wolsok/feat-shared-bvh-lab';
import { BvhSettingsStore } from './bvh-settings.store';
import { BvhSliderComponent } from './bvh-slider.component';

/** The heatmaps: the setting their brightest colour stands for. */
const HEATMAPS: Partial<
  Record<
    LayerId,
    {
      readonly key: 'maxSteps' | 'maxTests' | 'maxAllSteps';
      readonly unit: string;
    }
  >
> = {
  steps: { key: 'maxSteps', unit: 'steps' },
  tests: { key: 'maxTests', unit: 'tests' },
  allSteps: { key: 'maxAllSteps', unit: 'steps' },
};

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
  protected readonly heat = computed(
    () => HEATMAPS[this.store.settings().layer]
  );

  public readonly state = input.required<LabState | null>();

  private readonly shownSides = computed<readonly SideId[]>(() =>
    this.store.settings().compare ? SIDE_IDS : ['a']
  );
  /** how deep each tree is; one being built counts as deep as the last */
  private readonly depths = linkedSignal<
    LabState | null,
    Readonly<Record<SideId, number>>
  >({
    source: this.state,
    computation: (state, previous) => {
      const depthOf = (side: SideId) =>
        state?.sides[side]?.tree?.depth ?? previous?.value[side] ?? 0;
      return { a: depthOf('a'), b: depthOf('b') };
    },
  });
  /** the deepest tree on show ends the slider */
  protected readonly deepest = computed(
    () =>
      Math.max(...this.shownSides().map((side) => this.depths()[side])) ||
      Infinity
  );
  /** the boxes of each side in words, and whether they could be drawn */
  protected readonly boxes = computed(() => {
    const { compare, boxes: on, level } = this.store.settings();
    const boxes = this.state()?.boxes;
    return this.shownSides().flatMap((side) => {
      const shown = boxes?.[side];
      // those of the last level stay in the picture until the new ones are there
      return on && shown?.level === level
        ? [
            {
              side,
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
