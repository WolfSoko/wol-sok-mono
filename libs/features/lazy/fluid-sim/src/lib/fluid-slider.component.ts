import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { MatSliderModule } from '@angular/material/slider';
import { FLUID_RANGES } from '@wolsok/feat-shared-fluid-sim';
import { formatSetting, SliderControl } from './fluid-controls';

/** One number setting as a labelled slider that reports every move. */
@Component({
  selector: 'feat-lazy-fluid-sim-slider',
  imports: [MatSliderModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="label">
      <span>{{ control().label }}</span>
      <span class="value">{{ shown() }}</span>
    </div>
    <mat-slider [min]="range().min" [max]="range().max" [step]="range().step">
      <input
        #thumb
        matSliderThumb
        [attr.aria-label]="control().label"
        [attr.data-testid]="control().key"
        [value]="value()"
        (input)="valueChange.emit(thumb.valueAsNumber)"
      />
    </mat-slider>
  `,
  styles: `
    :host {
      display: block;
    }
    .label {
      display: flex;
      justify-content: space-between;
      font: var(--mat-sys-label-large);
    }
    .value {
      font-variant-numeric: tabular-nums;
      color: var(--mat-sys-on-surface-variant);
    }
    mat-slider {
      width: 100%;
      margin: 0;
    }
  `,
})
export class FluidSliderComponent {
  public readonly control = input.required<SliderControl>();
  public readonly value = input.required<number>();
  public readonly valueChange = output<number>();

  protected readonly range = computed(() => FLUID_RANGES[this.control().key]);
  protected readonly shown = computed(() =>
    formatSetting(this.value(), this.range().step)
  );
}
