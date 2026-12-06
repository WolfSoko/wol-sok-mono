/** The public replay pages behind Hosting (ADR 0011). */
import { logger } from 'firebase-functions/logger';
import { onRequest } from 'firebase-functions/v2/https';
import { reportError } from '../error-reports';
import { db } from '../runtime';
import { handleSite } from '../site/public-site';

/**
 * The public replay pages (ADR 0011): `/replays`, `/replays/{id}`, their
 * JSON and the replays' sitemap, server-rendered and cached by Hosting.
 * Reads `publicReplays` only. Hosting's rewrites to it come in a release
 * after this function is deployed - a rewrite to a function that does not
 * exist fails the hosting deploy.
 */
export const publicSite = onRequest(
  { memory: '256MiB', maxInstances: 10 },
  async (req, res) => {
    try {
      const page = await handleSite(db(), req.method, req.path, req.query);
      // Express leaves the body out for HEAD itself, with GET's headers.
      res.status(page.status).set(page.headers).send(page.body);
    } catch (error) {
      logger.error('publicSite failed', { path: req.path, error });
      // Before the answer: the instance may be frozen once it is sent.
      await reportError(error);
      res.status(500).set('Cache-Control', 'no-store').send('');
    }
  }
);
