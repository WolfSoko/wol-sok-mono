/**
 * Ezoic's placeholder ids of RollaPolla's ads, one per place (#3467,
 * owner's decision): the ids of the placeholders in the Ezoic dashboard
 * (EzoicAds > Ad Locations > Placeholders), which must match.
 */
export const AD_PLACEMENTS = {
  /** The home page, below "Hottest polls". */
  home: 101,
  /** /polls, between the search field and the list. */
  browse: 102,
  /** A poll's page, between the poll card and the chat. */
  poll: 103,
} as const;

export type AdPlacement = keyof typeof AD_PLACEMENTS;
