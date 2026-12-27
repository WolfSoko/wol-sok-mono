import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { AdminI18n } from '../i18n/admin-i18n.service';
import {
  axisTop,
  CHART_SIZE,
  chartX,
  chartY,
  pointAt,
  usageLines,
} from './usage-chart-geometry';

/**
 * One figure's line over the chosen range, with a value axis of its own from
 * 0. The drawing area is stretched to the card, so the labels are HTML beside
 * it and the strokes keep their width.
 */
@Component({
  selector: 'feat-lazy-bac-admin-usage-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatCardModule],
  template: `
    <mat-card appearance="outlined">
      <mat-card-content>
        <header>
          <h3>{{ label() }}</h3>
          <span class="value">{{ selectedValue() }}</span>
        </header>
        <div class="plot">
          <div class="values">
            <span>{{ i18n.number(top()) }}</span>
            <span>{{ i18n.number(top() / 2) }}</span>
            <span>0</span>
          </div>
          <svg
            [attr.viewBox]="viewBox"
            preserveAspectRatio="none"
            aria-hidden="true"
            (pointerdown)="pick($event)"
            (pointermove)="pick($event)"
            (pointercancel)="picked.emit(null)"
            (pointerleave)="leave($event)"
          >
            @for (y of gridLines; track y) {
              <line
                class="grid"
                x1="0"
                [attr.x2]="size"
                [attr.y1]="y"
                [attr.y2]="y"
              />
            }
            @if (cursor(); as cursor) {
              <line
                class="cursor"
                [attr.x1]="cursor.x"
                [attr.x2]="cursor.x"
                y1="0"
                [attr.y2]="size"
              />
            }
            <path class="line" [attr.d]="lines().line" />
            <path class="line open" [attr.d]="lines().open" />
            <path class="dots" [attr.d]="lines().dots" />
            @if (cursor()?.marker; as marker) {
              <path class="marker" [attr.d]="marker" />
            }
            <path class="dots ring" [attr.d]="lines().openDot" />
            <path class="dots hole" [attr.d]="lines().openDot" />
          </svg>
          <div class="times">
            @for (time of timeLabels(); track $index) {
              <span>{{ time }}</span>
            }
          </div>
        </div>
      </mat-card-content>
    </mat-card>
  `,
  styleUrl: './usage-chart.component.scss',
})
export class UsageChartComponent {
  protected readonly i18n = inject(AdminI18n);

  public readonly label = input.required<string>();
  /** The value of each point, oldest first; null without a snapshot. */
  public readonly values = input.required<readonly (number | null)[]>();
  /** The point whose value the head shows. */
  public readonly selected = input<number | null>(null);
  /** What the time axis says, evenly spread from its start to its end. */
  public readonly timeLabels = input<readonly string[]>([]);
  /** Whether the last point is not over yet: the way to it is dashed. */
  public readonly openEnd = input(false);
  /** The point the pointer is at, null once a mouse left or a finger scrolls. */
  public readonly picked = output<number | null>();

  protected readonly size = CHART_SIZE;
  protected readonly viewBox = `0 0 ${CHART_SIZE} ${CHART_SIZE}`;
  protected readonly gridLines = [0, CHART_SIZE / 2, CHART_SIZE];

  protected readonly top = computed(() => axisTop(this.values()));
  protected readonly lines = computed(() =>
    usageLines(this.values(), this.top(), { openEnd: this.openEnd() })
  );

  private readonly valueAtSelected = computed(() => {
    const point = this.selected();
    return point === null ? null : (this.values()[point] ?? null);
  });
  protected readonly selectedValue = computed(() => {
    const value = this.valueAtSelected();
    return value === null ? '–' : this.i18n.number(value);
  });
  protected readonly cursor = computed(() => {
    const point = this.selected();
    if (point === null) {
      return null;
    }
    const x = chartX(point, this.values().length);
    const value = this.valueAtSelected();
    return {
      x,
      marker: value === null ? null : `M${x} ${chartY(value, this.top())}h0`,
    };
  });

  protected pick(event: PointerEvent): void {
    const { left, width } = (
      event.currentTarget as Element
    ).getBoundingClientRect();
    this.picked.emit(
      pointAt((event.clientX - left) / width, this.values().length)
    );
  }

  /** A finger leaves by lifting: what it picked stays to be read. */
  protected leave(event: PointerEvent): void {
    if (event.pointerType !== 'touch') {
      this.picked.emit(null);
    }
  }
}
