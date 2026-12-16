import { DestroyRef, inject } from '@angular/core';
import { Router } from '@angular/router';
import { injectResponse } from '@analogjs/router/tokens';
import { PageTags } from '@wolsok/shared-page-tags';
import { homeUrl, SITE_URL } from '../../shared/site-url';

/** What a RollaPolla page says about itself in the document head. */
export type SitePageTags = {
  title: string;
  description: string;
  /** og:description, the text link previews show. */
  socialDescription: string;
  url: string;
  /** Kept out of search engines: robots `noindex`, no canonical, no og:url. */
  noindex: boolean;
};

/**
 * The site-wide tags from index.html, keep them in sync. Not read from the DOM:
 * after a server-rendered poll page the DOM already holds that poll's tags.
 */
export const SITE_TAGS: SitePageTags = {
  title: 'Polls for everyone | RollaPolla.com',
  description:
    'RollaPolla – easy polling for everyone: create a poll in seconds, share it and see live what others think.',
  socialDescription:
    'Easy polling for everyone: create a poll in seconds, share it and see live what others think.',
  url: homeUrl(),
  noindex: false,
};

/**
 * Returns a function that sets title, description, canonical URL, robots and
 * the link preview tags through `PageTags`. Call in an injection context, use
 * the result anywhere.
 */
export function injectApplyPageTags(): (tags: SitePageTags) => void {
  const pageTags = inject(PageTags);
  return (tags) => {
    pageTags.set(tags);
  };
}

/**
 * Gives a page its own tags and restores the site tags when the page goes.
 * Without a `url` the page gets its own, without query or hash; without
 * `noindex` it is indexable. Call in an injection context.
 */
export function usePageTags(
  tags: Omit<SitePageTags, 'url' | 'noindex'> &
    Partial<Pick<SitePageTags, 'url' | 'noindex'>>
): void {
  const apply = injectApplyPageTags();
  const url = tags.url ?? SITE_URL + inject(Router).url.split(/[?#]/)[0];
  apply({ ...tags, url, noindex: tags.noindex ?? false });
  inject(DestroyRef).onDestroy(() => apply(SITE_TAGS));
}

/**
 * Gives a page its own title and keeps it out of search engines (no
 * canonical either). Call in an injection context.
 */
export function useNoindexPage(title: string): void {
  usePageTags({ ...SITE_TAGS, url: undefined, title, noindex: true });
}

/**
 * Answers the server-rendered request with 404, so search engines drop the
 * page instead of seeing a soft 404. A no-op in the browser. Call in an
 * injection context.
 */
export function injectSetNotFoundStatus(): () => void {
  const response = injectResponse();
  return () => {
    if (response && !response.headersSent) {
      response.statusCode = 404;
    }
  };
}
