import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { MatSliderModule } from '@angular/material/slider';
import { LAB_RANGES, LabNumberKey } from '@wolsok/feat-shared-bvh-lab';

/** One number setting as a labelled slider that reports every move. */
@Component({
  selector: 'feat-lazy-bvh-lab-slider',
  imports: [MatSliderModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span>{{ label() }}</span>
    <mat-slider [min]="range().min" [max]="range().max" [step]="range().step">
      <input
        #thumb
        matSliderThumb
        [attr.aria-label]="label()"
        [attr.data-testid]="key()"
        [value]="inRange()"
        (input)="valueChange.emit(thumb.valueAsNumber)"
      />
    </mat-slider>
    <span class="value">{{ shown() }}</span>
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 12px;
      font: var(--mat-sys-label-large);
    }
    .value {
      min-width: 4ch;
      text-align: end;
      font-variant-numeric: tabular-nums;
    }
    mat-slider {
      flex: 1;
      min-width: 96px;
      margin: 0;
    }
  `,
})
export class BvhSliderComponent {
  public readonly key = input.required<LabNumberKey>();
  public readonly label = input.required<string>();
  public readonly value = input.required<number>();
  /** ends the slider earlier than the setting itself does */
  public readonly last = input(Infinity);
  public readonly valueChange = output<number>();

  protected readonly range = computed(() => {
    const range = LAB_RANGES[this.key()];
    return { ...range, max: Math.min(range.max, this.last()) };
  });
  /**
   * The browser moves the thumb when the range gets shorter; only a value that
   * changes along brings it back when the range grows again.
   */
  protected readonly inRange = computed(() =>
    Math.min(this.value(), this.range().max)
  );
  protected readonly shown = computed(() =>
    this.range().max === 1
      ? `${Math.round(this.inRange() * 100)} %`
      : String(this.inRange())
  );
}
