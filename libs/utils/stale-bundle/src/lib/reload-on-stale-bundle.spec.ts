import { KeyValueStorage } from '@wolsok/utils-browser-storage';
import {
  FailedLoad,
  isStaleBundleError,
  reloadOnStaleBundle,
} from './reload-on-stale-bundle';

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

  it('reloads at the target once, and not again right after', () => {
    const storage = memory();
    const reload = jest.fn();

    reloadOnStaleBundle(failed(stale), { storage, reload, now: 100_000 });
    reloadOnStaleBundle(failed(stale), { storage, reload, now: 105_000 });

    expect(reload).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledWith('/fourierAnalysis');

    reloadOnStaleBundle(failed(stale), { storage, reload, now: 120_000 });
    expect(reload).toHaveBeenCalledTimes(2);
  });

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

  it('keeps the guard for the time it is given', () => {
    const storage = memory();
    const reload = jest.fn();
    const guardMs = 60_000;

    reloadOnStaleBundle(failed(stale), { storage, reload, guardMs, now: 0 });
    reloadOnStaleBundle(failed(stale), {
      storage,
      reload,
      guardMs,
      now: 59_999,
    });
    expect(reload).toHaveBeenCalledTimes(1);

    reloadOnStaleBundle(failed(stale), {
      storage,
      reload,
      guardMs,
      now: 60_000,
    });
    expect(reload).toHaveBeenCalledTimes(2);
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
