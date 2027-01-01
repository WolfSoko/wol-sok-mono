import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { VariantRow } from './variant-history';

/** The builders tried on this view, side by side in numbers. */
@Component({
  selector: 'feat-lazy-bvh-lab-numbers',
  imports: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bvh-numbers.component.html',
  styleUrl: './bvh-numbers.component.scss',
})
export class BvhNumbersComponent {
  public readonly rows = input.required<readonly VariantRow[]>();
  /** the keys of the variants on show */
  public readonly current = input.required<readonly string[]>();
}
