import { inject, Injectable, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { AdminAccessService } from '../access/admin-access.service';
import type {
  CommandResult,
  CurationCommandType,
} from '@wolsok/feat-shared-bacteria-engine/cloud';
import {
  type AdminCommandInput,
  AdminCommandsService,
} from '../commands/admin-commands.service';
import { AdminI18n } from '../i18n/admin-i18n.service';
import {
  CommandDialogComponent,
  type CommandDialogData,
  type CommandDialogResult,
} from './command-dialog.component';

/** A moderation command, before the owner said why. */
export interface ModerationAction extends CommandDialogData {
  type: AdminCommandInput['type'];
  /** Null for a command with no target (`toggles.set`). */
  target: Record<string, unknown> | null;
  /** Arguments the dialog does not ask for, such as `toggles.set`'s values. */
  args?: Record<string, unknown>;
}

/**
 * Runs a moderation command the way every view does (ADR 0012): asks for
 * the reason in a dialog, sends the command, and tells the result in a
 * snack bar - with "Sign in again" when the rules want a fresher sign-in.
 * Null when the owner cancelled.
 */
@Injectable({ providedIn: 'root' })
export class AdminActionsService {
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly commands = inject(AdminCommandsService);
  private readonly access = inject(AdminAccessService);
  private readonly i18n = inject(AdminI18n);
  private readonly deletingUids = signal<ReadonlySet<string>>(new Set());

  /**
   * The players whose deletion is asked for and not answered yet: a second
   * one would erase the first one's command before its result is read.
   */
  public readonly deleting = this.deletingUids.asReadonly();

  public async run(action: ModerationAction): Promise<CommandResult | null> {
    const confirmed = await this.confirm(action);
    return confirmed === undefined
      ? null
      : this.send(() =>
          this.commands.send({
            type: action.type,
            target: action.target,
            reason: confirmed.reason,
            args: { ...action.args, ...confirmed.args },
          })
        );
  }

  /**
   * Deletes a player's account and data (#3394) - the confirmation names
   * the account by its name and its uid.
   */
  public async deleteAccount(
    uid: string,
    name: string
  ): Promise<CommandResult | null> {
    this.deletingUids.update((uids) => new Set([...uids, uid]));
    try {
      return await this.run({
        type: 'player.delete',
        target: { uid },
        subject: `${name} (${uid})`,
        warning: 'dialog.deleteWarning',
      });
    } finally {
      this.deletingUids.update(
        (uids) => new Set([...uids].filter((other) => other !== uid))
      );
    }
  }

  /** The same for the gallery's curation (`replayCommands`), without a reason. */
  public async runReplay(
    type: CurationCommandType,
    replayId: string,
    subject: string
  ): Promise<CommandResult | null> {
    const confirmed = await this.confirm({
      type: `replay.${type}`,
      subject,
      reason: false,
    });
    return confirmed === undefined
      ? null
      : this.send(() => this.commands.sendReplay(type, replayId));
  }

  private confirm(
    data: CommandDialogData
  ): Promise<CommandDialogResult | undefined> {
    return firstValueFrom(
      this.dialog
        .open<CommandDialogComponent, CommandDialogData, CommandDialogResult>(
          CommandDialogComponent,
          { data }
        )
        .afterClosed()
    );
  }

  private async send(
    command: () => Promise<CommandResult>
  ): Promise<CommandResult> {
    this.snackBar.open(this.i18n.t('command.sent'));
    let result: CommandResult;
    try {
      result = await command();
    } catch (error) {
      console.error('Could not send the command', error);
      result = { ok: false, error: 'internal' };
    }
    this.tell(result);
    return result;
  }

  private tell(result: CommandResult): void {
    if (result.ok) {
      this.snackBar.open(this.i18n.t('command.done'), undefined, {
        duration: 4000,
      });
      return;
    }
    if (result.error === 'sign-in-again') {
      this.snackBar
        .open(this.i18n.t('command.signInAgain'), this.i18n.t('gate.signIn'))
        .onAction()
        .subscribe(() => void this.access.signIn());
      return;
    }
    this.snackBar.open(
      this.i18n.t('command.failed', { error: result.error ?? 'internal' }),
      undefined,
      { duration: 8000 }
    );
  }
}
