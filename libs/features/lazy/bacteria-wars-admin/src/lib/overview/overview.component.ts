import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { type AdminCommand } from '@wolsok/feat-shared-bacteria-engine/cloud';
import { GameCloud } from '@wolsok/feat-bacteria-cloud';
import { AdminCommandsService } from '../commands/admin-commands.service';
import {
  AdminI18n,
  type AdminTextKey,
  AdminTextPipe,
} from '../i18n/admin-i18n.service';
import {
  type AdminStats,
  type Figure,
  FIGURE_GROUPS,
  parseAdminStats,
} from './admin-stats';
import { UsageHistoryComponent } from './usage-history.component';

/** The commands the overview sends: no target, no arguments. */
type OverviewCommandType = Extract<
  AdminCommand,
  { target: null; args: Record<string, never> }
>['type'];

/**
 * The admin area's start page (ADR 0012): the statistics of
 * `adminStats/now`, "Refresh" (`stats.refresh`) and the usage history.
 */
@Component({
  selector: 'feat-lazy-bac-admin-overview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AdminTextPipe,
    MatButtonModule,
    MatCardModule,
    UsageHistoryComponent,
  ],
  templateUrl: './overview.component.html',
  styleUrl: './overview.component.scss',
})
export class OverviewComponent {
  private readonly cloud = inject(GameCloud);
  private readonly commands = inject(AdminCommandsService);
  protected readonly i18n = inject(AdminI18n);

  protected readonly groups = Object.entries(FIGURE_GROUPS) as [
    keyof typeof FIGURE_GROUPS,
    readonly Figure[],
  ][];
  protected readonly stats = signal<AdminStats | null>(null);
  protected readonly refreshing = signal(false);
  /** The last refresh's outcome: an error id, or null. */
  protected readonly error = signal<string | null>(null);

  protected groupKey(group: keyof typeof FIGURE_GROUPS): AdminTextKey {
    return `overview.${group}`;
  }

  protected figureKey(figure: Figure): AdminTextKey {
    return `overview.figure.${figure}`;
  }

  /** Board entries or today's counters, by name. */
  protected sorted(counts: Record<string, number>): [string, number][] {
    return Object.entries(counts).sort(([a], [b]) => a.localeCompare(b));
  }

  public constructor() {
    const connection = this.cloud.firebase();
    if (connection === null) {
      return;
    }
    const { db, dbSdk } = connection;
    const stop = dbSdk.onSnapshot(
      dbSdk.doc(db, 'adminStats', 'now'),
      (snapshot) => this.stats.set(parseAdminStats(snapshot.data())),
      (error) => console.error('Could not read the statistics', error)
    );
    inject(DestroyRef).onDestroy(stop);
  }

  protected refresh(): Promise<void> {
    return this.send(['stats.refresh']);
  }

  /**
   * `stats.recount` sets the account total from Auth (once after launch,
   * then when in doubt); the refresh after it shows the new total.
   */
  protected recount(): Promise<void> {
    return this.send(['stats.recount', 'stats.refresh']);
  }

  /**
   * `presence.backfill` mirrors every friend list into the Realtime
   * Database (ADR 0012, 2026-10-26): once after the functions that keep
   * the mirror are deployed, before the status rule reads it.
   */
  protected backfill(): Promise<void> {
    return this.send(['presence.backfill']);
  }

  /** Sends the commands in turn, stopping at the first refusal. */
  private async send(types: readonly OverviewCommandType[]): Promise<void> {
    this.refreshing.set(true);
    this.error.set(null);
    try {
      for (const type of types) {
        const result = await this.commands.send({
          type,
          target: null,
          reason: '',
          args: {},
        });
        if (!result.ok) {
          this.error.set(result.error ?? 'internal');
          return;
        }
      }
    } catch (error) {
      console.error('Could not send the command', error);
      this.error.set('internal');
    } finally {
      this.refreshing.set(false);
    }
  }
}
