/** The gallery's daily pick (ADR 0011). */
import { logger } from 'firebase-functions/logger';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { FEATURE_BEST_ON } from '../config';
import { withSentry } from '../error-reports';
import { featureBest as pickBest } from '../gallery/feature-best';
import { accountInfo, db } from '../runtime';

/**
 * The gallery's daily pick for the UTC day before (ADR 0011): at 23:40
 * UTC, once the boards stopped verifying that day (`openDays` keeps it
 * open until 23:00), so the ranked attempts they verified are candidates.
 * Deployed only with `FEATURE_BEST_ON`.
 */
export const featureBest = FEATURE_BEST_ON
  ? onSchedule(
      {
        schedule: '40 23 * * *',
        timeZone: 'UTC',
        memory: '1GiB',
        timeoutSeconds: 1800,
        maxInstances: 1,
        retryCount: 0,
      },
      withSentry(async () => {
        const result = await pickBest(db(), Date.now(), accountInfo);
        logger.info('Gallery pick', result);
      })
    )
  : undefined;
