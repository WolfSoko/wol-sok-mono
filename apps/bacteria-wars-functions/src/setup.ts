/**
 * The app's setup, run once before the first function is defined:
 * `main.ts` imports it first. It cannot sit in `main.ts`' own body: the
 * bundle is ESM, so `main.ts`' re-exports are evaluated before its own
 * statements, and a trigger takes the global options (`setGlobalOptions`)
 * when it is defined. The endpoint snapshot of `main.spec.ts` fails when a
 * function misses them.
 */
import { initializeApp } from 'firebase-admin/app';
import { setGlobalOptions } from 'firebase-functions/v2';
import { REGION } from './config';
import { initErrorReports } from './error-reports';

// Only in a deployed function. Every handler is wrapped in `withSentry`,
// which reports what it throws and waits for the report.
initErrorReports();
initializeApp();
setGlobalOptions({ region: REGION, maxInstances: 5 });
