/** The owner's commands (ADR 0012). */
import { runAdminCommand } from '../admin/command';
import {
  accountUids,
  BAN_TOMBSTONE_KEY,
  db,
  isOwner,
  realtime,
  tombstoneOf,
  toggles,
} from '../runtime';
import { commandTrigger } from './command-trigger';

/**
 * The owner's command - see `runAdminCommand`. Every result is logged,
 * accepted or not.
 */
export const adminCommand = commandTrigger(
  // Up to the trigger's limit: a ban walks every board entry of the
  // player and clears out what others meet them in.
  {
    document: 'adminCommands/{id}',
    memory: '256MiB',
    cpu: 'gcf_gen1',
    timeoutSeconds: 540,
    secrets: [BAN_TOMBSTONE_KEY],
  },
  { label: 'Admin command', logEvery: true },
  (id, data, writer) =>
    runAdminCommand(db(), id, data, writer, {
      isOwner,
      realtime,
      tombstoneOf,
      accountUids,
      toggles,
    })
);
