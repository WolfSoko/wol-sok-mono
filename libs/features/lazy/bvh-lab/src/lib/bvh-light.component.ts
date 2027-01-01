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
import { LabNumberKey, LabState } from '@wolsok/feat-shared-bvh-lab';
import { BvhSettingsStore } from './bvh-settings.store';
import { BvhSliderComponent } from './bvh-slider.component';

/** The simple or the full light, and what the full one is made of. */
@Component({
  selector: 'feat-lazy-bvh-lab-light',
  imports: [
    BvhSliderComponent,
    DecimalPipe,
    MatButtonToggleModule,
    MatSlideToggleModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bvh-light.component.html',
  styleUrl: './bvh-light.component.scss',
})
export class BvhLightComponent {
  protected readonly store = inject(BvhSettingsStore);

  public readonly state = input.required<LabState | null>();

  /** the light in use, which the page may have picked itself */
  protected readonly light = computed(() => this.state()?.light ?? 'simple');
  /** what a pixel of side A costs; null until its first pass is complete */
  protected readonly cost = computed(
    () => this.state()?.sides.a?.light ?? null
  );

  protected set(key: LabNumberKey, value: number): void {
    this.store.update({ [key]: value });
  }
}
