import { DOCUMENT, Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Meta, Title } from '@angular/platform-browser';
import { RESPONSE, ServerResponse } from '@analogjs/router/tokens';
import {
  injectSetNotFoundStatus,
  SITE_TAGS,
  useNoindexPage,
  usePageTags,
} from './site-tags';

describe('site tags', () => {
  let canonical: HTMLLinkElement;

  beforeEach(() => {
    const document = TestBed.inject(DOCUMENT);
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    canonical.href = SITE_TAGS.url;
    document.head.appendChild(canonical);
  });

  afterEach(() =>
    TestBed.inject(DOCUMENT)
      .head.querySelectorAll('link[rel="canonical"]')
      .forEach((link) => link.remove())
  );

  it('gives a page its own tags and canonical URL, until it goes', () => {
    runInInjectionContext(TestBed.inject(Injector), () =>
      usePageTags({
        title: 'Browse polls | RollaPolla',
        description: 'All the polls',
        socialDescription: 'All the polls, short',
        url: 'https://rollapolla.com/polls',
      })
    );
    const meta = TestBed.inject(Meta);

    expect(TestBed.inject(Title).getTitle()).toBe('Browse polls | RollaPolla');
    expect(meta.getTag('name="description"')?.content).toBe('All the polls');
    expect(meta.getTag('property="og:description"')?.content).toBe(
      'All the polls, short'
    );
    expect(canonical.href).toBe('https://rollapolla.com/polls');

    TestBed.resetTestingModule();

    expect(canonical.href).toBe('https://rollapolla.com/');
    expect(meta.getTag('name="description"')?.content).toBe(
      SITE_TAGS.description
    );
  });

  it('keeps a noindex page out of search engines without canonical or og:url, until it goes', () => {
    const document = TestBed.inject(DOCUMENT);
    const meta = TestBed.inject(Meta);
    runInInjectionContext(TestBed.inject(Injector), () =>
      useNoindexPage('My polls | RollaPolla')
    );

    expect(meta.getTag('name="robots"')?.content).toBe('noindex');
    expect(meta.getTag('property="og:url"')).toBeNull();
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();

    TestBed.resetTestingModule();

    // the way back: the site tags create canonical and og:url anew
    expect(meta.getTag('name="robots"')?.content).toBe('index, follow');
    expect(meta.getTag('property="og:url"')?.content).toBe(
      'https://rollapolla.com/'
    );
    expect(
      document.head.querySelectorAll<HTMLLinkElement>('link[rel="canonical"]')
    ).toHaveLength(1);
    expect(
      document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
        ?.href
    ).toBe('https://rollapolla.com/');
  });
});

describe('injectSetNotFoundStatus', () => {
  it('answers a server-rendered request with 404', () => {
    const response = { statusCode: 200, headersSent: false };
    TestBed.configureTestingModule({
      providers: [
        { provide: RESPONSE, useValue: response as unknown as ServerResponse },
      ],
    });

    TestBed.runInInjectionContext(injectSetNotFoundStatus)();

    expect(response.statusCode).toBe(404);
  });

  it('does nothing in the browser', () => {
    expect(() =>
      TestBed.runInInjectionContext(injectSetNotFoundStatus)()
    ).not.toThrow();
  });
});
