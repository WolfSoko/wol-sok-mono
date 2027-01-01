import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSliderModule } from '@angular/material/slider';
import {
  describeEnd,
  describeStep,
  RAY_MARKS,
} from '@wolsok/feat-shared-bvh-lab';
import { PLAY_SPEEDS, RayPlayer } from './ray-player';

/** Steps through the walk of the followed ray, and says what happens. */
@Component({
  selector: 'feat-lazy-bvh-lab-ray-bar',
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatSlideToggleModule,
    MatSliderModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bvh-ray-bar.component.html',
  styleUrl: './bvh-ray-bar.component.scss',
  host: { role: 'group', 'aria-label': 'Follow the ray' },
})
export class BvhRayBarComponent {
  /** whether the sides need their names */
  public readonly comparing = input.required<boolean>();
  /** whether pixels have more rays than the one that is followed */
  public readonly fullLight = input(false);
  public readonly closed = output<void>();

  protected readonly player = inject(RayPlayer);
  protected readonly speeds = PLAY_SPEEDS;
  protected readonly marks = RAY_MARKS.map((mark) => ({
    ...mark,
    dashes: mark.dash.join(' '),
  }));
  protected readonly lines = computed(() =>
    this.player.progress().map(({ side, steps, index, finished }) => ({
      side,
      text: finished
        ? describeEnd(steps)
        : `Step ${index + 1} of ${steps.length}: ${describeStep(steps, index)}`,
    }))
  );
  /** What a screen reader says for a place; the slider counts from 1. */
  protected readonly named = (place: number): string =>
    place > this.player.end() ? 'End' : `Step ${place}`;
}
