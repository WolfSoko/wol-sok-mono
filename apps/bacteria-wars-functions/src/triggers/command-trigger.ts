import type { CommandResult } from '@wolsok/feat-shared-bacteria-engine/cloud';
import { logger } from 'firebase-functions/logger';
import {
  type DocumentOptions,
  type FirestoreAuthEvent,
  onDocumentCreatedWithAuthContext,
} from 'firebase-functions/v2/firestore';
import { withSentry } from '../error-reports';

/**
 * A command collection's trigger options: its document `<collection>/{id}`
 * and the rest as `onDocumentCreatedWithAuthContext` takes them, but no
 * `retry` - a failed command throws on (`runCommandDocument`), and a retry
 * would run it twice.
 */
export type CommandTriggerOptions = Omit<DocumentOptions, 'retry'> & {
  document: `${string}/{id}`;
};

/** How a command trigger logs what its command answered. */
export interface CommandLog {
  /** The command's name in the log: `<label> refused`, or `<label>`. */
  label: string;
  /** Log every result as `<label>`, not only a refusal. */
  logEvery?: boolean;
}

/**
 * Runs one command document with the uid that wrote it - a `run*` of the
 * command collection, which goes through `runCommandDocument`.
 */
export type RunCommand = (
  id: string,
  data: Record<string, unknown>,
  writer: string | undefined
) => Promise<CommandResult | null>;

/**
 * The trigger of a command collection (ADR 0011, 0012): on each created
 * document it runs `run` with the document's id, data and writer, and logs
 * the answer. A document without data runs nothing.
 */
export function commandTrigger(
  options: CommandTriggerOptions,
  log: CommandLog,
  run: RunCommand
) {
  return onDocumentCreatedWithAuthContext(
    options,
    withSentry(async (event) => {
      const data = event.data?.data();
      if (data === undefined) {
        return;
      }
      const id = event.params['id'];
      const result = await run(id, data, writerOf(event));
      if (log.logEvery === true) {
        logger.info(log.label, { id, result });
      } else if (result !== null && !result.ok) {
        logger.info(`${log.label} refused`, { id, result });
      }
    })
  );
}

/**
 * The uid that wrote the document, which `runCommandDocument` compares
 * with the command's `uid` - none for an unauthenticated write.
 */
function writerOf(
  event: Pick<FirestoreAuthEvent<unknown>, 'authType' | 'authId'>
): string | undefined {
  return event.authType === 'unauthenticated' ? undefined : event.authId;
}
