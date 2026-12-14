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
 *   address;
 * - `--legal-page-link-color`: links, the owner's email included;
 * - `--legal-page-padding`, `--legal-page-margin-inline`: the column's
 *   padding and its inline margin (`auto` centres it);
 * - `--legal-page-heading-font-family` (both headings, unless
 *   `--legal-page-h1-font-family` or `--legal-page-h2-font-family` sets
 *   one) and `--legal-page-h1-size|weight|line-height`,
 *   `--legal-page-h2-size|weight|line-height`: the headings.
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
