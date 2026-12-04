/** The Play Games triggers of the Android app (#3175, #3187). */
import {
  PLAY_GAMES_ADOPTIONS,
  PLAY_GAMES_SIGN_INS,
} from '@wolsok/feat-shared-bacteria-engine/cloud';
import { defineSecret } from 'firebase-functions/params';
import { applyPlayGamesTombstone } from '../admin/tombstones';
import { PLAY_GAMES_ON, PLAY_GAMES_WEB_CLIENT_ID } from '../config';
import { authAccounts } from '../play-games/accounts';
import { syncPlayGamesAchievements } from '../play-games/achievements';
import { runPlayGamesAdoption } from '../play-games/adoption-command';
import { runPlayGamesSignIn } from '../play-games/command';
import { playGamesPlayer } from '../play-games/player';
import {
  auth,
  BAN_TOMBSTONE_KEY,
  db,
  playGamesTombstoneOf,
  realtime,
} from '../runtime';
import { commandTrigger } from './command-trigger';

/** The web OAuth client's secret, for Play Games' server auth codes. */
const PLAY_GAMES_CLIENT_SECRET = defineSecret('PLAY_GAMES_CLIENT_SECRET');

/**
 * The Play Games sign-in of the Android app (#3175 step 2): links the
 * player behind the command's code to its writer's account, or hands a
 * guest the account the player is linked to, and writes a custom token for
 * the account it settled on beside the result; then unlocks that account's
 * earned achievements on Play Games (step 3). Off with `PLAY_GAMES_ON`.
 */
export const playGamesSignIn = PLAY_GAMES_ON
  ? commandTrigger(
      {
        document: `${PLAY_GAMES_SIGN_INS}/{id}`,
        memory: '256MiB',
        cpu: 'gcf_gen1',
        // The sign-in, then the achievement sync's budget and its last call.
        timeoutSeconds: 120,
        secrets: [PLAY_GAMES_CLIENT_SECRET, BAN_TOMBSTONE_KEY],
      },
      { label: 'Play Games sign-in' },
      (id, data, writer) => {
        const client = {
          id: PLAY_GAMES_WEB_CLIENT_ID,
          secret: PLAY_GAMES_CLIENT_SECRET.value(),
        };
        return runPlayGamesSignIn(db(), id, data, writer, {
          player: (code) => playGamesPlayer(code, client, fetch),
          tombstone: (playerId, uid) =>
            applyPlayGamesTombstone(
              db(),
              realtime,
              uid,
              playGamesTombstoneOf(playerId),
              Date.now()
            ),
          accounts: async () => authAccounts(await auth()),
          syncAchievements: (uid, games) =>
            syncPlayGamesAchievements(db(), uid, games),
          now: Date.now,
        });
      }
    )
  : undefined;

/**
 * A Google account adopting a Play-only account (#3187): moves the Play
 * Games links of the account it adopted to it, once that account released
 * itself in the same tab and its progress landed. Off with `PLAY_GAMES_ON`.
 */
export const playGamesAdoption = PLAY_GAMES_ON
  ? commandTrigger(
      {
        document: `${PLAY_GAMES_ADOPTIONS}/{id}`,
        memory: '256MiB',
        cpu: 'gcf_gen1',
        timeoutSeconds: 60,
      },
      { label: 'Play Games adoption' },
      (id, data, writer) =>
        runPlayGamesAdoption(db(), id, data, writer, {
          accounts: async () => authAccounts(await auth()),
          now: Date.now,
        })
    )
  : undefined;
