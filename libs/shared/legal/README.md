# shared-legal

What the sites' legal pages share, from the main entry `@wolsok/shared-legal`:

- `SITE_OWNER`: who runs them (name, email, postal address, VAT ID), the provider of
  the legal notices (Impressum) of Bacteria Wars, RollaPolla and wolsok.de
  and the controller their privacy policies name. Change it here, once.
- `SiteOwnerComponent` (`<wolsok-site-owner emailLabel="E-Mail" />`): that
  owner as an address block, a line each. The page styles the element and
  sets the link colour through `--site-owner-link-color`.
- `EmailForwardingComponent` (`<wolsok-email-forwarding lang="de" />`): what
  happens to mail to an address at wolsok.de (ImprovMX forwards it to Gmail),
  as the privacy policies say it, in German or English. Inline text: the page
  puts it into a paragraph of its own. The services it names are
  `EMAIL_FORWARDING` (`lib/email-forwarding.ts`).
- `LegalLinksComponent` (`<wolsok-legal-links />`) and `OWNER_LEGAL_PAGES`:
  a footer line linking the owner's privacy policy and legal notice on
  wolsok.de, for the experiment sites without legal pages of their own.

The legal pages themselves come from the entry `@wolsok/shared-legal/pages`,
so a site that takes only the links or the owner's data from the main entry
does not bundle them (tree-shaking keeps every component of an entry an app
imports):

- `LegalNoticeComponent` (`<wolsok-legal-notice [sites]="['wolsok.de']"
  linkedThirdParties="Seiten Dritter wie GitHub" privacyPath="/privacy" />`): the legal
  notice (Impressum, § 5 DDG, § 18 Abs. 1 MStV), German (binding) and an
  English summary, with the sections every site shares (provider, contact,
  VAT ID, dispute resolution, liability, copyright). The inputs hold what
  differs: the sites it covers (written as running text, `a, b und c`),
  what the site links to (the liability sentence's object) and the privacy
  policy's router path. Change the wording here, once.
- `LegalPageComponent` (`<wolsok-legal-page>`): the reading column the
  legal pages put their content into. Not encapsulated, every rule scoped
  to the element; colours and type come from `--legal-page-*` custom
  properties the page sets on its host (listed in the component's doc
  comment: column, body text, spacing, colours, the headings as `font`
  shorthands and the space between the articles; the date line under a title
  is `<p class="legal-page-note">`), so an app's stylesheet for its legal pages sets only those.

`npx nx test shared-legal` runs its specs (Jest).
