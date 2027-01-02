import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { GameCloud } from '@wolsok/feat-bacteria-cloud';
import {
  AdminI18n,
  type AdminTextKey,
  AdminTextPipe,
} from '../i18n/admin-i18n.service';
import { UsageChartComponent } from './usage-chart.component';
import {
  firstRecorded,
  newestRecorded,
  stepStart,
  USAGE_FIGURES,
  USAGE_RANGES,
  type UsageFigure,
  type UsageHistory,
  usageHistory,
  type UsageRangeId,
  usageWindow,
} from './usage-history';
import { readSnapshots } from './usage-snapshots';

/** Where the read of the chosen range stands. */
type UsageRead = 'loading' | 'failed' | UsageHistory;

/** Up to this many points the time axis names the hour, not only the day. */
const MAX_POINTS_WITH_HOURS = 48;

/** How often the clock is read again, so a view left open notices midnight. */
const CLOCK_TICK_MS = 60_000;

/**
 * The usage history of the overview (#3531): the hourly snapshots of a date
 * range as one chart per figure, on the same time axis. The charts together
 * are one slider: the pointer or the arrow keys pick a point in time, and
 * every chart shows its value there.
 */
@Component({
  selector: 'feat-lazy-bac-admin-usage-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AdminTextPipe,
    MatButtonModule,
    MatButtonToggleModule,
    UsageChartComponent,
  ],
  templateUrl: './usage-history.component.html',
  styleUrl: './usage-history.component.scss',
})
export class UsageHistoryComponent {
  private readonly cloud = inject(GameCloud);
  protected readonly i18n = inject(AdminI18n);

  protected readonly rangeIds = Object.keys(USAGE_RANGES) as UsageRangeId[];
  protected readonly figures = USAGE_FIGURES;

  protected readonly rangeId = signal<UsageRangeId>('48h');
  private readonly range = computed(() => USAGE_RANGES[this.rangeId()]);
  protected readonly isDaily = computed(() => this.range().step === 'day');

  /** How often the owner asked to read the range again. */
  private readonly reloads = signal(0);
  protected readonly read = signal<UsageRead>('loading');
  protected readonly history = computed(() => {
    const read = this.read();
    return typeof read === 'string' ? null : read;
  });
  protected readonly newest = computed(() => {
    const history = this.history();
    return history === null ? null : newestRecorded(history);
  });

  /** The clock the open day is judged by: read every minute and per answer. */
  private readonly now = signal(Date.now());

  /** Whether the newest point is the current UTC day, which is not over yet. */
  protected readonly hasOpenDay = computed(() => {
    const history = this.history();
    const newest = this.newest();
    return (
      this.isDaily() &&
      history !== null &&
      newest !== null &&
      history.times[newest] === stepStart(this.now(), 'day')
    );
  });

  /** The time picked, by its ms: a new snapshot moves the points. */
  private readonly pickedTime = signal<number | null>(null);
  /** The point the charts show: the picked one, else the newest snapshot. */
  protected readonly selected = computed(() => {
    const picked = this.history()?.times.indexOf(this.pickedTime() ?? NaN);
    return picked === undefined || picked === -1 ? this.newest() : picked;
  });
  protected readonly selectedTime = computed(() => {
    const history = this.history();
    const point = this.selected();
    if (history === null || point === null) {
      return '';
    }
    const time = this.timeName(history.times[point]);
    return this.hasOpenDay() && point === history.times.length - 1
      ? this.i18n.t('usage.soFar', { time })
      : time;
  });
  /** What a screen reader says of the selected point. */
  protected readonly spoken = computed(() => {
    const history = this.history();
    const point = this.selected();
    if (history === null || point === null) {
      return '';
    }
    const figures = this.figures.flatMap((figure) => {
      const value = history.values[figure][point];
      return value === null
        ? []
        : [`${this.i18n.t(this.figureKey(figure))} ${this.i18n.number(value)}`];
    });
    const values = figures.join(', ') || this.i18n.t('usage.noSnapshot');
    return `${this.selectedTime()}: ${values}`;
  });

  /** The first snapshot's time where the range starts before it, or null. */
  protected readonly recordedSince = computed(() => {
    const history = this.history();
    const first = history === null ? null : firstRecorded(history);
    return history === null || first === null || first === 0
      ? null
      : this.timeName(history.times[first]);
  });
  /** The time axis' labels: its start, middle and end. */
  protected readonly timeLabels = computed(() => {
    const times = this.history()?.times ?? [];
    const hours = times.length <= MAX_POINTS_WITH_HOURS && !this.isDaily();
    return [0, (times.length - 1) / 2, times.length - 1].map((point) =>
      this.i18n.axisTime(times[Math.round(point)] ?? 0, { hours })
    );
  });

  public constructor() {
    const clock = setInterval(() => this.now.set(Date.now()), CLOCK_TICK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(clock));
    effect((onCleanup) => {
      const range = this.range();
      this.reloads();
      onCleanup(untracked(() => this.readRange(range)));
    });
  }

  protected figureKey(figure: UsageFigure): AdminTextKey {
    return `usage.figure.${figure}`;
  }

  protected rangeKey(id: UsageRangeId): AdminTextKey {
    return `usage.range.${id}`;
  }

  /** Reads the range again: a daily one does not follow, a failed read ended. */
  protected reload(): void {
    if (this.read() !== 'loading') {
      this.reloads.update((count) => count + 1);
    }
  }

  protected pick(point: number | null): void {
    this.pickedTime.set(
      point === null ? null : (this.history()?.times[point] ?? null)
    );
  }

  /** Moves the selected point as a slider's keys do. */
  protected onKey(event: KeyboardEvent): void {
    const last = (this.history()?.times.length ?? 0) - 1;
    const point = this.selected() ?? last;
    const targets: Partial<Record<string, number>> = {
      ArrowLeft: point - 1,
      ArrowDown: point - 1,
      ArrowRight: point + 1,
      ArrowUp: point + 1,
      Home: 0,
      End: last,
    };
    const target = targets[event.key];
    const isShortcut = event.altKey || event.ctrlKey || event.metaKey;
    if (target === undefined || isShortcut) {
      return;
    }
    event.preventDefault();
    this.pick(Math.min(last, Math.max(0, target)));
  }

  private timeName(time: number): string {
    return this.isDaily()
      ? this.i18n.date(time, { utc: true })
      : this.i18n.dateTime(time, { utc: true });
  }

  /**
   * Reads a range; returns what ends the read. The hourly ranges follow every
   * new snapshot. The daily ones are read once: up to 2,160 documents, which
   * an open page would read again on every reconnect.
   */
  private readRange(range: (typeof USAGE_RANGES)[UsageRangeId]): () => void {
    this.read.set('loading');
    this.pickedTime.set(null);
    const failed = (error: unknown) => {
      console.error('Could not read the snapshots', error);
      this.read.set('failed');
    };
    const connection = this.cloud.firebase();
    if (connection === null) {
      failed(new Error('No connection to the game cloud'));
      return () => undefined;
    }
    const [start] = usageWindow(range, Date.now());
    return readSnapshots(
      connection,
      { start, live: range.step === 'hour' },
      {
        next: (snapshots) => {
          const now = Date.now();
          this.now.set(now);
          this.read.set(usageHistory(snapshots, range, now));
        },
        failed,
      }
    );
  }
}
