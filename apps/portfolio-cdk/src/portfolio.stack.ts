import { SpaStack } from '@wolsok/spa-cdk-stack';
import { App, RemovalPolicy } from 'aws-cdk-lib';

const STACK_NAME = 'Portfolio';

/** Ezoic's ads.txt manager for wolsok.de, which keeps its seller lines current. */
export const ADS_TXT_MANAGER_URL =
  'https://srv.adstxtmanager.com/19390/wolsok.de';

/**
 * Step 2 of #3466 switches this on (and drops `public/ads.txt`), once
 * ADS_TXT_MANAGER_URL answers 200 and lists the google.com line of today's
 * `public/ads.txt`; until wolsok.de is registered with Ezoic it answers 404.
 */
export const ADS_TXT_REDIRECT_ON = false;

/** The portfolio's prerendered not-found page (`NOT_FOUND_PAGE_PATH`). */
const NOT_FOUND_PAGE = '404/index.html';

/**
 * The stack of wolsok.de, serving the prerendered portfolio below
 * `buildOutputPath`.
 *
 * Each prerendered page is at <page>/index.html, which CloudFront in front of
 * S3 does not resolve for /<page> by itself, so the SPA stack's viewer-request
 * function does (`resolveFolderIndex`); with it the stack also uploads every
 * page's index.html no-cache and refuses a page folder with a `.` in its name
 * at synth. A trailing slash (/career/) redirects to the bare path, so each
 * page keeps one URL. Every path without a page
 * gets the prerendered not-found page with status 404, not the home page.
 * With `adsTxtRedirect` (ADS_TXT_REDIRECT_ON by default) `/ads.txt`
 * redirects to Ezoic's ads.txt manager.
 */
export function createPortfolioStack(
  app: App,
  buildOutputPath: string,
  { adsTxtRedirect = ADS_TXT_REDIRECT_ON }: { adsTxtRedirect?: boolean } = {}
): SpaStack {
  return new SpaStack(app, STACK_NAME, {
    env: {
      region: 'eu-central-1',
      account: '088632064895',
    },
    buildOutputPath,
    domainName: 'wolsok.de',
    bucketRemovalPolicy: RemovalPolicy.DESTROY,
    resolveFolderIndex: true,
    redirectTrailingSlash: true,
    redirects: adsTxtRedirect ? { '/ads.txt': ADS_TXT_MANAGER_URL } : undefined,
    notFoundPage: NOT_FOUND_PAGE,
    // Crawlers and AdSense read these by name.
    noCacheFiles: [
      'ads.txt',
      'app-ads.txt',
      'robots.txt',
      'sitemap.xml',
      'favicon.ico',
    ],
  });
}
