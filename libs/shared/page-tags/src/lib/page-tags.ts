import { DOCUMENT } from '@angular/common';
import { DestroyRef, effect, inject, Injectable } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';

/**
 * What a page says about itself in the document head. A field left out
 * leaves its tags as they are.
 */
export interface PageTagValues {
  /** The `<title>` and `og:title`. */
  readonly title?: string;
  /** `description`, and `og:description` unless `socialDescription` is given. */
  readonly description?: string;
  /** `og:description`, where link previews get another text than search. */
  readonly socialDescription?: string;
  /** The canonical link and `og:url`; a `noindex` page gets neither. */
  readonly url?: string;
  /** `og:type`. */
  readonly type?: string;
  /**
   * `true`: robots `noindex`, and no canonical link or `og:url`, since
   * search engines read a canonical beside `noindex` as mixed signals.
   * `false`: robots `index, follow`.
   */
  readonly noindex?: boolean;
}

/** Puts back what a {@link PageTags.set} changed. */
export type RestorePageTags = () => void;

type MetaAttribute = 'name' | 'property';

const NOINDEX = 'noindex';
const INDEX = 'index, follow';

/**
 * Sets a page's title, description, canonical link, robots and Open Graph
 * tags, the one place of the workspace that writes them. Only `DOCUMENT`,
 * `Title` and `Meta`, so it runs on the server too.
 */
@Injectable({ providedIn: 'root' })
export class PageTags {
  private readonly document = inject(DOCUMENT);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);

  /**
   * Sets the tags of the given fields and returns a function that puts
   * every tag it touched back as it was, a missing one removed again.
   */
  public set(tags: PageTagValues): RestorePageTags {
    const restores: RestorePageTags[] = [];
    const writeMeta = (
      attribute: MetaAttribute,
      key: string,
      content: string | null
    ): void => {
      restores.push(this.snapshotMeta(attribute, key));
      this.writeMeta(attribute, key, content);
    };

    if (tags.title !== undefined) {
      restores.push(this.snapshotTitle());
      this.title.setTitle(tags.title);
      writeMeta('property', 'og:title', tags.title);
    }
    if (tags.description !== undefined) {
      writeMeta('name', 'description', tags.description);
    }
    const socialDescription = tags.socialDescription ?? tags.description;
    if (socialDescription !== undefined) {
      writeMeta('property', 'og:description', socialDescription);
    }
    if (tags.type !== undefined) {
      writeMeta('property', 'og:type', tags.type);
    }
    if (tags.noindex !== undefined) {
      writeMeta('name', 'robots', tags.noindex ? NOINDEX : INDEX);
    }
    const url = tags.noindex ? null : tags.url;
    if (url !== undefined) {
      writeMeta('property', 'og:url', url);
      restores.push(this.snapshotCanonical());
      this.writeCanonical(url);
    }

    return () => restores.reverse().forEach((restore) => restore());
  }

  private writeMeta(
    attribute: MetaAttribute,
    key: string,
    content: string | null
  ): void {
    if (content === null) {
      this.meta.removeTag(`${attribute}="${key}"`);
    } else {
      this.meta.updateTag({ [attribute]: key, content });
    }
  }

  private snapshotMeta(attribute: MetaAttribute, key: string): RestorePageTags {
    const previous = this.meta.getTag(`${attribute}="${key}"`)?.content ?? null;
    return () => this.writeMeta(attribute, key, previous);
  }

  private snapshotTitle(): RestorePageTags {
    if (!this.document.head.querySelector('title')) {
      return () => this.document.head.querySelector('title')?.remove();
    }
    const previous = this.title.getTitle();
    return () => this.title.setTitle(previous);
  }

  private canonicalLink(): HTMLLinkElement | null {
    return this.document.head.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]'
    );
  }

  /** Points the one canonical link at `url`; `null` removes it. */
  private writeCanonical(url: string | null): void {
    const existing = this.canonicalLink();
    if (url === null) {
      existing?.remove();
      return;
    }
    const link = existing ?? this.document.createElement('link');
    link.rel = 'canonical';
    link.href = url;
    if (!existing) {
      this.document.head.appendChild(link);
    }
  }

  private snapshotCanonical(): RestorePageTags {
    const previous = this.canonicalLink()?.getAttribute('href') ?? null;
    return () => this.writeCanonical(previous);
  }
}

/**
 * Gives the calling component its tags while it lives: fixed ones once, or
 * the result of `tags` again on every change of the signals it reads. On
 * destroy, puts back what was there before the page. One component at a time
 * owns a page's tags (the routed page: the router destroys the old one before
 * it creates the next); two living owners of the same tag would restore over
 * each other. Call in an injection
 * context.
 */
export function usePageTags(tags: PageTagValues | (() => PageTagValues)): void {
  const pageTags = inject(PageTags);
  let restore: RestorePageTags | undefined;
  // Each change first puts back the tags from before the page, so leaving
  // restores those, even for a field only a later change set.
  const apply = (values: PageTagValues): void => {
    restore?.();
    restore = pageTags.set(values);
  };

  if (typeof tags === 'function') {
    effect(() => apply(tags()));
  } else {
    apply(tags);
  }
  inject(DestroyRef).onDestroy(() => restore?.());
}
