import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Meta, Title } from '@angular/platform-browser';
import { PageTags, usePageTags, type PageTagValues } from './page-tags';

describe('PageTags', () => {
  let pageTags: PageTags;
  let title: Title;
  let meta: Meta;
  let doc: Document;

  beforeEach(() => {
    pageTags = TestBed.inject(PageTags);
    title = TestBed.inject(Title);
    meta = TestBed.inject(Meta);
    doc = TestBed.inject(DOCUMENT);
  });

  afterEach(() => {
    doc.head
      .querySelectorAll('meta, link[rel="canonical"]')
      .forEach((element) => element.remove());
  });

  const content = (selector: string): string | undefined =>
    meta.getTag(selector)?.content;
  const canonicals = (): HTMLLinkElement[] =>
    Array.from(doc.head.querySelectorAll('link[rel="canonical"]'));

  it('sets the title, the description and their Open Graph tags', () => {
    pageTags.set({ title: 'Home', description: 'All about home' });

    expect(title.getTitle()).toBe('Home');
    expect(content('property="og:title"')).toBe('Home');
    expect(content('name="description"')).toBe('All about home');
    expect(content('property="og:description"')).toBe('All about home');
  });

  it('gives link previews their own description where one is given', () => {
    pageTags.set({ description: 'For search', socialDescription: 'For chat' });

    expect(content('name="description"')).toBe('For search');
    expect(content('property="og:description"')).toBe('For chat');
  });

  it('sets the Open Graph type', () => {
    pageTags.set({ type: 'article' });

    expect(content('property="og:type"')).toBe('article');
  });

  it('leaves the tags of fields it is not given alone', () => {
    title.setTitle('Kept');
    meta.updateTag({ name: 'description', content: 'Kept too' });
    meta.updateTag({ name: 'robots', content: 'index, follow' });

    pageTags.set({ type: 'website' });

    expect(title.getTitle()).toBe('Kept');
    expect(content('name="description"')).toBe('Kept too');
    expect(content('name="robots"')).toBe('index, follow');
    expect(content('property="og:url"')).toBeUndefined();
    expect(canonicals()).toHaveLength(0);
  });

  it('sets the canonical link and og:url of an indexable page', () => {
    pageTags.set({ url: 'https://example.com/a', noindex: false });

    expect(canonicals().map((link) => link.href)).toEqual([
      'https://example.com/a',
    ]);
    expect(content('property="og:url"')).toBe('https://example.com/a');
    expect(content('name="robots"')).toBe('index, follow');
  });

  it('reuses the canonical link there is, never adding a second', () => {
    pageTags.set({ url: 'https://example.com/a' });
    pageTags.set({ url: 'https://example.com/b' });

    expect(canonicals().map((link) => link.href)).toEqual([
      'https://example.com/b',
    ]);
  });

  it('gives a noindex page no canonical link and no og:url, whatever its url', () => {
    pageTags.set({ url: 'https://example.com/a' });

    pageTags.set({ url: 'https://example.com/hidden', noindex: true });

    expect(content('name="robots"')).toBe('noindex');
    expect(canonicals()).toHaveLength(0);
    expect(content('property="og:url"')).toBeUndefined();
  });

  it('puts back every tag it changed, as it was', () => {
    title.setTitle('Site');
    meta.updateTag({ name: 'description', content: 'The site' });
    meta.updateTag({ name: 'robots', content: 'index, follow' });
    pageTags.set({ url: 'https://example.com/' });

    const restore = pageTags.set({
      title: 'Page',
      description: 'The page',
      type: 'article',
      url: 'https://example.com/page',
      noindex: false,
    });
    restore();

    expect(title.getTitle()).toBe('Site');
    expect(content('name="description"')).toBe('The site');
    expect(content('name="robots"')).toBe('index, follow');
    expect(content('property="og:url"')).toBe('https://example.com/');
    expect(canonicals().map((link) => link.href)).toEqual([
      'https://example.com/',
    ]);
  });

  it('removes again the tags that were not there before', () => {
    const restore = pageTags.set({
      title: 'Page',
      description: 'The page',
      type: 'article',
      url: 'https://example.com/page',
      noindex: false,
    });
    restore();

    for (const selector of [
      'property="og:title"',
      'name="description"',
      'property="og:description"',
      'property="og:type"',
      'property="og:url"',
      'name="robots"',
    ]) {
      expect(content(selector)).toBeUndefined();
    }
    expect(canonicals()).toHaveLength(0);
  });

  it('removes again a title element that was not there before', () => {
    doc.head.querySelector('title')?.remove();

    const restore = pageTags.set({ title: 'Page' });
    restore();

    expect(doc.head.querySelector('title')).toBeNull();
  });

  it('puts the canonical link back that a noindex page took away', () => {
    pageTags.set({ url: 'https://example.com/' });

    const restore = pageTags.set({ noindex: true });
    restore();

    expect(canonicals().map((link) => link.href)).toEqual([
      'https://example.com/',
    ]);
    expect(content('property="og:url"')).toBe('https://example.com/');
    expect(content('name="robots"')).toBeUndefined();
  });
});

describe('usePageTags', () => {
  const pageTitle = signal('First');

  @Component({
    selector: 'wolsok-static-tags-host',
    template: '',
    changeDetection: ChangeDetectionStrategy.OnPush,
  })
  class StaticTagsHostComponent {
    public constructor() {
      usePageTags({ title: 'Static', noindex: true });
    }
  }

  @Component({
    selector: 'wolsok-live-tags-host',
    template: '',
    changeDetection: ChangeDetectionStrategy.OnPush,
  })
  class LiveTagsHostComponent {
    public constructor() {
      usePageTags((): PageTagValues => ({ title: pageTitle(), noindex: true }));
    }
  }

  let title: Title;
  let meta: Meta;

  beforeEach(() => {
    title = TestBed.inject(Title);
    meta = TestBed.inject(Meta);
    title.setTitle('Site');
    meta.removeTag('name="robots"');
  });

  it('keeps fixed tags while the component lives and puts back the old ones', () => {
    const fixture = TestBed.createComponent(StaticTagsHostComponent);

    expect(title.getTitle()).toBe('Static');
    expect(meta.getTag('name="robots"')?.content).toBe('noindex');

    fixture.destroy();

    expect(title.getTitle()).toBe('Site');
    expect(meta.getTag('name="robots"')).toBeNull();
  });

  it('follows the signals its tags read, and puts back what was there before the page', async () => {
    pageTitle.set('First');
    const fixture = TestBed.createComponent(LiveTagsHostComponent);
    await fixture.whenStable();
    expect(title.getTitle()).toBe('First');

    pageTitle.set('Second');
    await fixture.whenStable();
    expect(title.getTitle()).toBe('Second');

    fixture.destroy();

    expect(title.getTitle()).toBe('Site');
    expect(meta.getTag('name="robots"')).toBeNull();
  });
});
