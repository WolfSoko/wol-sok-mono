/**
 * Ezoic placeholder ids of wolsok.de's ad places (#3466, request 2674): 101
 * and 102 are Ezoic's usual defaults, to be replaced by the ids the owner
 * reads in the Ezoic dashboard (EzoicAds > Ad Positions > Placeholders).
 */
export const PLACEHOLDER_IDS = {
  /** Home page, between the "Open source" and the "Blog" sections. */
  home: 101,
  /** End of every blog article, above its buttons. */
  article: 102,
} as const;
