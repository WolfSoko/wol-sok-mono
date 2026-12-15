import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
} from '@angular/core';

/**
 * The reading column of the owner's legal pages (legal notice, privacy
 * policy): the page puts its content inside. It sets width and spacing and
 * reads colours and type from custom properties, which the page sets on
 * its own host (they inherit), with neutral defaults:
 *
 * - `--legal-page-color`: the column's text, headings included;
 * - `--legal-page-text-color`: paragraphs, list items and the owner's
 *   address; `--legal-page-muted-color`: the date line `p.legal-page-note`;
 * - `--legal-page-link-color`: links, the owner's email included;
 * - `--legal-page-max-width`, `--legal-page-padding`,
 *   `--legal-page-margin-inline`: the column's width, padding and inline
 *   margin (`auto` centres it);
 * - `--legal-page-font`, `--legal-page-line-height`: the body text;
 *   `--legal-page-block-margin`: the space above and below paragraphs,
 *   lists and the owner's address (`--legal-page-owner-margin` for the
 *   address alone); `--legal-page-list-indent`: the lists' indent;
 * - `--legal-page-h1-font`, `--legal-page-h2-font`, `--legal-page-h3-font`:
 *   the headings, each a `font` shorthand (`var(--mat-sys-headline-medium)`
 *   on a Material theme); `--legal-page-h2-color`;
 * - `--legal-page-article-gap`, `--legal-page-article-divider` (a
 *   `border-top`) and `--legal-page-article-divider-space` (below it):
 *   between the German and the English article.
 *
 * Not encapsulated, since the content it styles is the page's (projected
 * nodes carry the page's encapsulation): every rule is scoped to this
 * element (and its class `wolsok-legal-page`, which it sets itself), so it
 * styles nothing outside it.
 */
@Component({
  selector: 'wolsok-legal-page',
  template: '<ng-content />',
  styleUrl: './legal-page.component.scss',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'wolsok-legal-page' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LegalPageComponent {}
