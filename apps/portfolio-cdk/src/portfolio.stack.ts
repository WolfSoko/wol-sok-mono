import { EU_CENTRAL_1, wolsokEnv } from '@wolsok/infra-cdk-app';
import { SpaStack } from '@wolsok/spa-cdk-stack';
import { App, RemovalPolicy } from 'aws-cdk-lib';

const STACK_NAME = 'Portfolio';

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
 */
export function createPortfolioStack(
  app: App,
  buildOutputPath: string
): SpaStack {
  return new SpaStack(app, STACK_NAME, {
    env: wolsokEnv(EU_CENTRAL_1),
    buildOutputPath,
    domainName: 'wolsok.de',
    bucketRemovalPolicy: RemovalPolicy.DESTROY,
    resolveFolderIndex: true,
    redirectTrailingSlash: true,
    notFoundPage: NOT_FOUND_PAGE,
    // Crawlers, AdSense and browsers read these by name, which has no hash.
    noCacheFiles: [
      'ads.txt',
      'app-ads.txt',
      'robots.txt',
      'sitemap.xml',
      'favicon.ico',
      'favicon.svg',
      'apple-touch-icon.png',
    ],
  });
}
