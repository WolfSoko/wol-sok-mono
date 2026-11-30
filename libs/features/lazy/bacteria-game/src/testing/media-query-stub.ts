/**
 * A stand-in for `matchMedia`, which jsdom lacks, shared by every helper
 * that lets the page believe something about its device: each sets the
 * answer to its own query and leaves the others' alone.
 */

/** What each stubbed query answers, by its text. */
const answers = new Map<string, boolean>();

/**
 * Lets `matchMedia(query)` answer `matches` from now on - every query no
 * spec set does not match - and returns the way back: the query unset, and
 * the page without `matchMedia` again once none is left.
 */
export function stubMediaQuery(query: string, matches: boolean): () => void {
  answers.set(query, matches);
  Object.defineProperty(globalThis, 'matchMedia', {
    value: mediaQueryList,
    configurable: true,
    writable: true,
  });
  return () => {
    answers.delete(query);
    if (answers.size === 0) {
      Reflect.deleteProperty(globalThis, 'matchMedia');
    }
  };
}

/** The list a query answers with: fixed, so its listeners never fire. */
function mediaQueryList(query: string): MediaQueryList {
  return {
    matches: answers.get(query) ?? false,
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    // The CDK's breakpoint observer (behind Material's high-contrast
    // detection) still listens the old way.
    addListener: jest.fn(),
    removeListener: jest.fn(),
  } as unknown as MediaQueryList;
}
