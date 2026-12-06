/** The TURN relay of online matches (ADR 0020). */
import { parseTurnKey } from '@wolsok/feat-shared-bacteria-engine/cloud';
import { logger } from 'firebase-functions/logger';
import { defineSecret } from 'firebase-functions/params';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { RELAY_ON } from '../config';
import { withSentry } from '../error-reports';
import { refreshRelay as refreshRelayOf } from '../relay/refresh-relay';
import { db } from '../runtime';

/**
 * The TURN key of Cloudflare Realtime (ADR 0020), `{ id, token }`, which
 * `tools-relay:turn-key` stores: only `refreshRelay` names it.
 */
const CLOUDFLARE_TURN_KEY = defineSecret('CLOUDFLARE_TURN_KEY');

/**
 * Every 30 minutes: fresh credentials for the TURN relay of online
 * matches into `relay/turn` (ADR 0020), valid an hour, so a failed run
 * leaves the last ones for the next. Off with `RELAY_ON`.
 */
export const refreshRelay = RELAY_ON
  ? onSchedule(
      {
        schedule: 'every 30 minutes',
        memory: '256MiB',
        timeoutSeconds: 60,
        maxInstances: 1,
        retryCount: 0,
        secrets: [CLOUDFLARE_TURN_KEY],
      },
      withSentry(async () => {
        const { expireAt } = await refreshRelayOf(
          db(),
          parseTurnKey(CLOUDFLARE_TURN_KEY.value()),
          fetch,
          Date.now()
        );
        logger.info('Relay refreshed', {
          expireAt: new Date(expireAt).toISOString(),
        });
      })
    )
  : undefined;
