import type { KeyValueStorage } from '@wolsok/utils-browser-storage';
import { isTwaSession } from './twa-session';

const APP_PACKAGE = 'de.wolsok.bacteriawars';
const APP_REFERRER = `android-app://${APP_PACKAGE}`;
const BLOCKED = new DOMException('blocked', 'SecurityError');

/** Opens the page at `search`, coming from `referrer`. */
function openPage({ search = '', referrer = '' } = {}): void {
  history.replaceState(null, '', `/${search}`);
  jest.spyOn(document, 'referrer', 'get').mockReturnValue(referrer);
}

/** A browser that withholds the site data: the mere access throws. */
function withholdSessionStorage(): void {
  jest.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
    throw BLOCKED;
  });
}

function throwingStorage(): KeyValueStorage {
  const fail = (): never => {
    throw BLOCKED;
  };
  return { getItem: fail, setItem: fail, removeItem: fail };
}

describe('isTwaSession', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    sessionStorage.clear();
    history.replaceState(null, '', '/');
  });

  it.each([
    ['the launch URL', { search: '?source=twa' }],
    ["the app's referrer", { referrer: APP_REFERRER }],
    ["the app's referrer with a slash", { referrer: `${APP_REFERRER}/` }],
  ])('knows the app by %s, also after a reload', (_, page) => {
    openPage(page);
    expect(isTwaSession(document, APP_PACKAGE)).toBe(true);

    openPage();
    expect(isTwaSession(document, APP_PACKAGE)).toBe(true);
  });

  it.each([
    ['a plain visit', {}],
    ['another source', { search: '?source=pwa' }],
    ["another app's referrer", { referrer: 'android-app://com.example/' }],
  ])('is false for %s', (_, page) => {
    openPage(page);

    expect(isTwaSession(document, APP_PACKAGE)).toBe(false);
  });

  it('keeps the flag in the storage it is given', () => {
    const storage = {
      getItem: jest.fn().mockReturnValue(null),
      setItem: jest.fn(),
      removeItem: jest.fn(),
    };
    openPage({ search: '?source=twa' });

    isTwaSession(document, APP_PACKAGE, storage);

    expect(storage.setItem).toHaveBeenCalledWith('bacteria-game.twa', '1');
    expect(sessionStorage).toHaveLength(0);
  });

  it('answers from the URL and the referrer where the storage throws', () => {
    openPage({ search: '?source=twa' });
    expect(isTwaSession(document, APP_PACKAGE, throwingStorage())).toBe(true);

    openPage();
    expect(isTwaSession(document, APP_PACKAGE, throwingStorage())).toBe(false);
  });

  it('answers from the URL and the referrer where the browser withholds the storage', () => {
    withholdSessionStorage();

    openPage({ search: '?source=twa' });
    expect(isTwaSession(document, APP_PACKAGE)).toBe(true);

    openPage({ referrer: APP_REFERRER });
    expect(isTwaSession(document, APP_PACKAGE)).toBe(true);

    openPage();
    expect(isTwaSession(document, APP_PACKAGE)).toBe(false);
  });
});
