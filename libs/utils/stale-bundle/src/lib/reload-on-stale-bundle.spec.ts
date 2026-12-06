import { KeyValueStorage } from '@wolsok/utils-browser-storage';
import {
  FailedLoad,
  isStaleBundleError,
  openAnew,
  ReloadingLocation,
  reloadOnStaleBundle,
} from './reload-on-stale-bundle';

describe('openAnew', () => {
  function at(href: string): ReloadingLocation & {
    reload: jest.Mock;
    assign: jest.Mock;
  } {
    return { href, reload: jest.fn(), assign: jest.fn() };
  }

  it('opens another URL', () => {
    const location = at('https://x/');
    openAnew(location, '/privacy');
    expect(location.assign).toHaveBeenCalledWith('/privacy');
    expect(location.reload).not.toHaveBeenCalled();
  });

  it.each([undefined, 'https://x/#friend=abc', '/#friend=abc'])(
    'reloads the page itself for %s, which a hash would only jump to',
    (url) => {
      const location = at('https://x/#friend=abc');
      openAnew(location, url);
      expect(location.reload).toHaveBeenCalledTimes(1);
      expect(location.assign).not.toHaveBeenCalled();
    }
  );
});

describe('isStaleBundleError', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://x/chunk-1.js',
    'error loading dynamically imported module: https://x/chunk-1.js',
    'Importing a module script failed.',
    // A production build's error of a @defer block whose chunk is gone.
    'NG0750',
    'NG0750: Loading dependencies for `@defer` block failed',
  ])('tells a missing bundle: %s', (message) => {
    expect(isStaleBundleError(new TypeError(message))).toBe(true);
  });

  it.each(['Cannot match any routes', 'NG07500', 'boom'])(
    'leaves other errors alone: %s',
    (message) => {
      expect(isStaleBundleError(new Error(message))).toBe(false);
    }
  );

  it('reads errors that are no Error', () => {
    expect(isStaleBundleError('Importing a module script failed.')).toBe(true);
    expect(isStaleBundleError(undefined)).toBe(false);
  });
});

describe('reloadOnStaleBundle', () => {
  const stale = new TypeError(
    'Failed to fetch dynamically imported module: https://x/chunk-1.js'
  );

  function failed(error: unknown): FailedLoad {
    return { error, url: '/fourierAnalysis' };
  }

  function memory(): KeyValueStorage {
    const values = new Map<string, string>();
    return {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => void values.set(key, value),
      removeItem: (key) => void values.delete(key),
    };
  }

  it.each([
    // The default guard, then one an app passes.
    { guardMs: undefined, inGuard: 9_999, after: 10_000 },
    { guardMs: 60_000, inGuard: 59_999, after: 60_000 },
  ])(
    'reloads at the target once, and not again within $after ms',
    ({ guardMs, inGuard, after }) => {
      const storage = memory();
      const reload = jest.fn();
      const attempt = (now: number): void =>
        reloadOnStaleBundle(failed(stale), { storage, reload, guardMs, now });

      attempt(0);
      attempt(inGuard);
      expect(reload).toHaveBeenCalledTimes(1);
      expect(reload).toHaveBeenCalledWith('/fourierAnalysis');

      attempt(after);
      expect(reload).toHaveBeenCalledTimes(2);
    }
  );

  it('does not reload offline, or without a guard it can keep', () => {
    const reload = jest.fn();
    const blocked: KeyValueStorage = {
      getItem: () => {
        throw new DOMException('blocked', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('blocked', 'SecurityError');
      },
      removeItem: () => undefined,
    };
    const full: KeyValueStorage = {
      ...memory(),
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    };

    reloadOnStaleBundle(failed(stale), {
      storage: memory(),
      reload,
      online: false,
    });
    reloadOnStaleBundle(failed(stale), { storage: blocked, reload });
    reloadOnStaleBundle(failed(stale), { storage: full, reload });

    expect(reload).not.toHaveBeenCalled();
  });

  it('leaves other errors alone', () => {
    const reload = jest.fn();
    reloadOnStaleBundle(failed(new Error('boom')), {
      storage: memory(),
      reload,
    });
    expect(reload).not.toHaveBeenCalled();
  });
});
