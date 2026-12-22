import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';
import type { FoundAccount } from '@wolsok/feat-shared-bacteria-engine/cloud';
import { AdminCommandsService } from '../commands/admin-commands.service';
import { AdminI18n, AdminTextPipe } from '../i18n/admin-i18n.service';
import { AdminActionsService } from '../moderation/admin-actions.service';
import { ListFooterComponent } from '../moderation/list-footer.component';
import { PagedList } from '../moderation/paged-list';

/** One search, a new object for each, so the same name can be asked again. */
export interface AccountSearch {
  prefix: string;
}

/**
 * The Play-only accounts whose Firebase Auth name starts with a text
 * (#3394): a player who asks for deletion by email gives that name, and may
 * have no online profile the profile search could find. The owner deletes
 * the account right here.
 */
@Component({
  selector: 'feat-lazy-bac-admin-found-accounts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AdminTextPipe,
    ListFooterComponent,
    MatButtonModule,
    MatTableModule,
    RouterLink,
  ],
  template: `
    <p>{{ 'accounts.hint' | adminT: { prefix: search().prefix } }}</p>
    @if (total() > list.rows().length) {
      <p>
        {{
          'accounts.more'
            | adminT: { shown: list.rows().length, total: total() }
        }}
      </p>
    }
    <table mat-table [dataSource]="list.rows()">
      <ng-container matColumnDef="name">
        <th mat-header-cell *matHeaderCellDef>
          {{ 'profiles.player' | adminT }}
        </th>
        <td mat-cell *matCellDef="let row">
          <a [routerLink]="['../player', row.uid]">{{ row.name }}</a>
        </td>
      </ng-container>
      <ng-container matColumnDef="uid">
        <th mat-header-cell *matHeaderCellDef>
          {{ 'profiles.uid' | adminT }}
        </th>
        <td mat-cell *matCellDef="let row">
          <code>{{ row.uid }}</code>
        </td>
      </ng-container>
      <ng-container matColumnDef="created">
        <th mat-header-cell *matHeaderCellDef>
          {{ 'accounts.created' | adminT }}
        </th>
        <td mat-cell *matCellDef="let row">
          {{ row.createdAt === null ? '' : i18n.dateTime(row.createdAt) }}
        </td>
      </ng-container>
      <ng-container matColumnDef="active">
        <th mat-header-cell *matHeaderCellDef>
          {{ 'accounts.active' | adminT }}
        </th>
        <td mat-cell *matCellDef="let row">
          {{ row.activeAt === null ? '' : i18n.dateTime(row.activeAt) }}
        </td>
      </ng-container>
      <ng-container matColumnDef="actions">
        <th mat-header-cell *matHeaderCellDef>
          {{ 'profiles.actions' | adminT }}
        </th>
        <td mat-cell *matCellDef="let row">
          <button
            mat-button
            type="button"
            [disabled]="deleting().has(row.uid)"
            (click)="deleteAccount(row)"
          >
            {{ 'type.player.delete' | adminT }}
          </button>
        </td>
      </ng-container>
      <tr mat-header-row *matHeaderRowDef="columns"></tr>
      <tr mat-row *matRowDef="let row; columns: columns"></tr>
    </table>
    <feat-lazy-bac-admin-list-footer [list]="list" />
  `,
  styles: `
    table {
      width: 100%;
    }
    a {
      color: inherit;
    }
    code {
      font-size: 0.8rem;
      word-break: break-all;
    }
  `,
})
export class FoundAccountsComponent {
  private readonly commands = inject(AdminCommandsService);
  private readonly actions = inject(AdminActionsService);

  protected readonly i18n = inject(AdminI18n);
  protected readonly deleting = this.actions.deleting;

  public readonly search = input.required<AccountSearch>();

  protected readonly columns = ['name', 'uid', 'created', 'active', 'actions'];
  protected readonly list = new PagedList<FoundAccount>();
  /** How many accounts match, of which the list shows the first. */
  protected readonly total = signal(0);

  public constructor() {
    effect(() => {
      const { prefix } = this.search();
      untracked(() => void this.find(prefix));
    });
  }

  protected async deleteAccount(account: FoundAccount): Promise<void> {
    const result = await this.actions.deleteAccount(account.uid, account.name);
    if (result?.ok) {
      this.list.rows.update((rows) =>
        rows.filter(({ uid }) => uid !== account.uid)
      );
      this.total.update((total) => total - 1);
    }
  }

  private find(prefix: string): Promise<void> {
    this.total.set(0);
    return this.list.load(async () => {
      const { accounts, total } = await this.commands.findAccounts(prefix);
      if (prefix === this.search().prefix) {
        this.total.set(total);
      }
      return { rows: accounts, next: null };
    });
  }
}
