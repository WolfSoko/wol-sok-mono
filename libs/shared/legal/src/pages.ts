/**
 * `@wolsok/shared-legal/pages`: the legal pages themselves, the notice's
 * common sections and the reading column. An entry of its own, so a site
 * that takes only the footer's links or the owner's data from the main
 * entry (the experiment remotes) does not bundle them: tree-shaking keeps
 * every component of an entry it imports (#3418).
 */
export { LegalNoticeComponent } from './lib/legal-notice.component';
export { LegalPageComponent } from './lib/legal-page.component';
