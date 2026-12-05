import type { KeyValueStorage } from '@wolsok/utils-browser-storage';
import {
  P5_VERSION,
  skipP5TranslationDownload,
} from './skip-p5-translation-download';

function memoryStorage(
  entries: Record<string, string> = {}
): KeyValueStorage & {
  entries: Record<string, string>;
} {
  return {
    entries,
    getItem: (key) => entries[key] ?? null,
    setItem: (key, value) => {
      entries[key] = value;
    },
    removeItem: (key) => {
      delete entries[key];
    },
  };
}

describe('skipP5TranslationDownload', () => {
  it('stores an empty translation under the key p5 looks up', () => {
    const storage = memoryStorage();

    skipP5TranslationDownload('de-DE', storage);

    expect(storage.entries).toEqual({ [`de-DE-${P5_VERSION}`]: '{}' });
  });

  it('keeps a translation p5 cached before', () => {
    const cached = '{"abc":"Übersetzt"}';
    const storage = memoryStorage({ [`de-DE-${P5_VERSION}`]: cached });

    skipP5TranslationDownload('de-DE', storage);

    expect(storage.entries).toEqual({ [`de-DE-${P5_VERSION}`]: cached });
  });

  it.each(['', '{"cut short'])(
    'replaces an entry p5 could not parse: %j',
    (unreadable) => {
      const storage = memoryStorage({ [`en-US-${P5_VERSION}`]: unreadable });

      skipP5TranslationDownload('en-US', storage);

      expect(storage.entries).toEqual({ [`en-US-${P5_VERSION}`]: '{}' });
    }
  );

  it('does nothing without a storage', () => {
    expect(() => skipP5TranslationDownload('en-US', undefined)).not.toThrow();
  });

  it('throws nothing where the storage refuses the write', () => {
    const refusing: KeyValueStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('denied', 'SecurityError');
      },
      removeItem: () => undefined,
    };

    expect(() => skipP5TranslationDownload('en-US', refusing)).not.toThrow();
  });
});
