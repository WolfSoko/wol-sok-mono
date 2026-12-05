import type { LoadingWaveHandle } from '@wolsok/loading-wave/core';
import { rippleShader } from '@wolsok/loading-wave/core';
import * as shadersEntry from '@wolsok/loading-wave/shaders';
import { KeyValueStorage } from '@wolsok/utils-browser-storage';
import {
  SPLASH_ENDING_CLASS,
  SPLASH_FADE_TIMEOUT_MS,
  SPLASH_SHADER_KEY,
  SplashDeps,
  startSplash,
} from './splash';

function memoryStorage(entries: Record<string, string> = {}): KeyValueStorage {
  const store = new Map(Object.entries(entries));
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => void store.set(key, value),
    removeItem: (key) => void store.delete(key),
  };
}

function fakeWave(): jest.Mocked<LoadingWaveHandle> {
  return {
    setLoading: jest.fn(),
    setOptions: jest.fn(),
    activeRenderer: jest.fn(() => 'webgl' as const),
    settled: jest.fn(() => Promise.resolve()),
    dispose: jest.fn(),
  };
}

describe('startSplash', () => {
  let element: HTMLElement;
  let wave: jest.Mocked<LoadingWaveHandle>;
  let timers: (() => void)[];

  function deps(overrides: Partial<SplashDeps> = {}): SplashDeps {
    return {
      startWave: jest.fn(() => wave),
      importShaders: jest.fn(async () => shadersEntry),
      storage: memoryStorage(),
      random: () => 0,
      reducedMotion: () => false,
      setTimer: (callback) => void timers.push(callback),
      ...overrides,
    };
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    element = document.createElement('div');
    document.body.append(element);
    wave = fakeWave();
    timers = [];
  });

  afterEach(() => element.remove());

  it('starts the wave on the element with the picked shader', async () => {
    const splashDeps = deps({ random: () => 0.99 });

    startSplash(element, splashDeps);
    await settle();

    expect(splashDeps.startWave).toHaveBeenCalledWith(
      element,
      expect.objectContaining({ shader: shadersEntry.sparkFrontShader })
    );
  });

  it('remembers the shader it showed and never shows it twice in a row', async () => {
    const storage = memoryStorage({ [SPLASH_SHADER_KEY]: 'rippleShader' });
    const splashDeps = deps({ storage });

    startSplash(element, splashDeps);
    await settle();

    expect(splashDeps.startWave).toHaveBeenCalledWith(
      element,
      expect.objectContaining({ shader: shadersEntry.circuitTracesShader })
    );
    expect(storage.getItem(SPLASH_SHADER_KEY)).toBe('circuitTracesShader');
  });

  it('loads the shaders entry only for a built-in shader', async () => {
    const splashDeps = deps({ random: () => 0 });

    startSplash(element, splashDeps);
    await settle();

    expect(splashDeps.importShaders).not.toHaveBeenCalled();
    expect(splashDeps.startWave).toHaveBeenCalledWith(
      element,
      expect.objectContaining({ shader: rippleShader })
    );
  });

  it('starts without a storage', async () => {
    const splashDeps = deps({ storage: undefined });

    startSplash(element, splashDeps);
    await settle();

    expect(splashDeps.startWave).toHaveBeenCalled();
  });

  describe('end', () => {
    it('fades the element out and removes it with the wave once the fade ran', async () => {
      const splash = startSplash(element, deps());
      await settle();

      const ended = splash.end();
      expect(element.classList).toContain(SPLASH_ENDING_CLASS);
      expect(element.isConnected).toBe(true);
      expect(wave.dispose).not.toHaveBeenCalled();

      element.dispatchEvent(new Event('transitionend'));
      await ended;

      expect(wave.dispose).toHaveBeenCalled();
      expect(element.isConnected).toBe(false);
    });

    it('ignores a transition of a child', async () => {
      const child = document.createElement('span');
      element.append(child);
      const splash = startSplash(element, deps());
      await settle();

      void splash.end();
      child.dispatchEvent(new Event('transitionend', { bubbles: true }));
      await settle();

      expect(element.isConnected).toBe(true);
    });

    it('removes the element after a timeout when no transition ends', async () => {
      const setTimer = jest.fn((callback: () => void) => {
        timers.push(callback);
      });
      const splash = startSplash(element, deps({ setTimer }));
      await settle();

      const ended = splash.end();
      expect(setTimer).toHaveBeenCalledWith(
        expect.any(Function),
        SPLASH_FADE_TIMEOUT_MS
      );
      timers.forEach((fire) => fire());
      await ended;

      expect(wave.dispose).toHaveBeenCalled();
      expect(element.isConnected).toBe(false);
    });

    it('removes the element at once with reduced motion', async () => {
      const splash = startSplash(element, deps({ reducedMotion: () => true }));
      await settle();

      await splash.end();

      expect(element.classList).not.toContain(SPLASH_ENDING_CLASS);
      expect(wave.dispose).toHaveBeenCalled();
      expect(element.isConnected).toBe(false);
    });

    it('ends once when asked twice', async () => {
      const splash = startSplash(element, deps({ reducedMotion: () => true }));
      await settle();

      await Promise.all([splash.end(), splash.end()]);

      expect(wave.dispose).toHaveBeenCalledTimes(1);
    });

    it('removes the element even when the wave fails to go', async () => {
      wave.dispose.mockImplementation(() => {
        throw new Error('dispose failed');
      });
      const splash = startSplash(element, deps({ reducedMotion: () => true }));
      await settle();

      await expect(splash.end()).rejects.toThrow('dispose failed');

      expect(element.isConnected).toBe(false);
    });

    it('never starts the wave when it ends before the shader arrived', async () => {
      let deliver: (entry: typeof shadersEntry) => void = () => undefined;
      const splashDeps = deps({
        random: () => 0.5,
        reducedMotion: () => true,
        importShaders: () => new Promise((resolve) => (deliver = resolve)),
      });
      const splash = startSplash(element, splashDeps);

      await splash.end();
      deliver(shadersEntry);
      await settle();

      expect(splashDeps.startWave).not.toHaveBeenCalled();
      expect(element.isConnected).toBe(false);
    });
  });
});
