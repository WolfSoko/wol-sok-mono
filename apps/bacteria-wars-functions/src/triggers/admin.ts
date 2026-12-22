/** The owner's commands (ADR 0012). */
import { runAdminCommand } from '../admin/command';
import { remoteTogglesOf } from '../admin/toggles';
import {
  accountDeletion,
  authUsers,
  BAN_TOMBSTONE_KEY,
  db,
  isOwner,
  realtime,
  tombstoneOf,
  userRecord,
} from '../runtime';
import { commandTrigger } from './command-trigger';

/** The feature toggles in Remote Config, loaded on first use. */
const toggles = remoteTogglesOf(async () =>
  (await import('firebase-admin/remote-config')).getRemoteConfig()
);

/** Every account's uid - `stats.recount`. */
async function accountUids(): Promise<string[]> {
  const uids: string[] = [];
  for await (const user of authUsers()) {
    uids.push(user.uid);
  }
  return uids;
}

/**
 * The owner's command - see `runAdminCommand`. Every result is logged,
 * accepted or not.
 */
export const adminCommand = commandTrigger(
  // Up to the trigger's limit: a ban walks every board entry of the
  // player and clears out what others meet them in. The memory is
  // `deleteOwnAccount`'s, as `player.delete` runs the same erasure.
  {
    document: 'adminCommands/{id}',
    memory: '512MiB',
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
      users: authUsers,
      account: userRecord,
      deletion: accountDeletion,
      toggles,
    })
);
