import { inject, Injectable } from '@angular/core';
import {
  commandEnvelope,
  type FirebaseConnection,
  GameCloud,
} from '@wolsok/feat-bacteria-cloud';
import {
  type AdminCommandType,
  type CommandResult,
  type CurationCommandType,
  DESTRUCTIVE_COMMAND_TYPES,
  type FoundAccounts,
  parseCommandResult,
  parseFoundAccounts,
} from '@wolsok/feat-shared-bacteria-engine/cloud';
import type { DocumentReference } from 'firebase/firestore';
import { AdminAccessService } from '../access/admin-access.service';
import { DESTRUCTIVE_REPLAY_TYPES } from './command-types';

/** A command as the admin views send it; the envelope is added here. */
export interface AdminCommandInput {
  type: AdminCommandType;
  target: Record<string, unknown> | null;
  /** Why, 1 to 200 characters; empty where the type may leave it out. */
  reason: string;
  args: Record<string, unknown>;
}

/** A command's result, and its document as the function left it. */
interface CommandAnswer {
  result: CommandResult;
  /** Undefined where no document answered. */
  document?: Record<string, unknown>;
}

/**
 * How long `send` waits for the function's `result`: past the trigger's
 * 540 s, after which no result will come.
 */
export const RESULT_TIMEOUT_MS = 600_000;

/**
 * Sends the owner's commands (ADR 0012): writes `adminCommands/{id}` and
 * waits for the `adminCommand` function to write its `result` back -
 * `timeout` when none comes within {@link RESULT_TIMEOUT_MS}.
 * `sign-in-again` without sending when a destructive type needs a fresher
 * sign-in than the owner's, which the rules would refuse.
 */
@Injectable({ providedIn: 'root' })
export class AdminCommandsService {
  private readonly cloud = inject(GameCloud);
  private readonly access = inject(AdminAccessService);

  public async send(
    command: AdminCommandInput,
    now: number = Date.now()
  ): Promise<CommandResult> {
    return (await this.sendAdmin(command, now)).result;
  }

  /**
   * The Play-only accounts whose Auth name starts with `prefix` (#3394,
   * `accounts.find`), which the function writes on the command. Throws
   * when it refuses or does not answer.
   */
  public async findAccounts(
    prefix: string,
    now: number = Date.now()
  ): Promise<FoundAccounts> {
    const { result, document } = await this.sendAdmin(
      { type: 'accounts.find', target: null, reason: '', args: { prefix } },
      now
    );
    const found = parseFoundAccounts(document?.['found']);
    if (!result.ok || found === null) {
      throw new Error(
        `The account search failed: ${result.error ?? 'no accounts'}`
      );
    }
    return found;
  }

  private sendAdmin(
    command: AdminCommandInput,
    now: number
  ): Promise<CommandAnswer> {
    return this.write(
      'adminCommands',
      {
        type: command.type,
        target: command.target,
        ...(command.reason === '' ? {} : { reason: command.reason }),
        args: command.args,
      },
      DESTRUCTIVE_COMMAND_TYPES.includes(command.type),
      now
    );
  }

  /**
   * Sends the owner's gallery curation (ADR 0011): a `replayCommands`
   * document, which `replayCommand` runs and answers like `adminCommand`.
   * `feature` takes a stored replay's id, `unfeature` and `anonymise` a
   * public one's or a stored one's; those two, which cannot be taken back,
   * want a fresh sign-in too.
   */
  public async sendReplay(
    type: CurationCommandType,
    replayId: string,
    now: number = Date.now()
  ): Promise<CommandResult> {
    const { result } = await this.write(
      'replayCommands',
      { type, replayId },
      DESTRUCTIVE_REPLAY_TYPES.includes(type),
      now
    );
    return result;
  }

  /** Writes a command in the owner's name and waits for its result. */
  private async write(
    collection: 'adminCommands' | 'replayCommands',
    fields: Record<string, unknown>,
    destructive: boolean,
    now: number
  ): Promise<CommandAnswer> {
    const connection = this.cloud.firebase();
    const uid = this.access.uid();
    if (connection === null || uid === null) {
      return { result: { ok: false, error: 'not-admin' } };
    }
    if (destructive && !this.access.signedInLately(now)) {
      return { result: { ok: false, error: 'sign-in-again' } };
    }
    const { db, dbSdk } = connection;
    const ref = await dbSdk.addDoc(dbSdk.collection(db, collection), {
      ...commandEnvelope(dbSdk, uid, now),
      ...fields,
    });
    return this.answer(connection, ref);
  }

  /**
   * Waits for the function's `result` on a command document - `timeout`
   * when none comes within {@link RESULT_TIMEOUT_MS}, `internal` for a
   * failure without its error.
   */
  private answer(
    { dbSdk }: FirebaseConnection,
    ref: DocumentReference
  ): Promise<CommandAnswer> {
    return new Promise<CommandAnswer>((resolve, reject) => {
      const timer = setTimeout(() => {
        stop();
        resolve({ result: { ok: false, error: 'timeout' } });
      }, RESULT_TIMEOUT_MS);
      const stop = dbSdk.onSnapshot(
        ref,
        (snapshot) => {
          const result = parseCommandResult(snapshot.get('result'));
          if (result !== null) {
            clearTimeout(timer);
            stop();
            resolve({
              result: result.ok
                ? { ok: true }
                : { ok: false, error: result.error ?? 'internal' },
              document: snapshot.data(),
            });
          }
        },
        (error) => {
          clearTimeout(timer);
          stop();
          reject(error);
        }
      );
    });
  }
}
