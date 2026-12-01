import { rippleShader } from '@wolsok/loading-wave/core';
import * as shadersEntry from '@wolsok/loading-wave/shaders';
import {
  loadSplashShader,
  pickSplashShader,
  SPLASH_SHADERS,
} from './splash-shader';

describe('SPLASH_SHADERS', () => {
  it('holds the ripple and every built-in shader of the shaders entry', () => {
    expect([...SPLASH_SHADERS].sort()).toEqual(
      ['rippleShader', ...Object.keys(shadersEntry)].sort()
    );
  });
});

describe('pickSplashShader', () => {
  const evenly = (count: number): number[] =>
    Array.from({ length: count }, (_, step) => step / count);

  it('reaches every shader without one shown before', () => {
    const picks = evenly(SPLASH_SHADERS.length).map((random) =>
      pickSplashShader(random, null)
    );

    expect(new Set(picks)).toEqual(new Set(SPLASH_SHADERS));
  });

  it('never repeats the last shader and reaches every other one', () => {
    for (const last of SPLASH_SHADERS) {
      const picks = evenly(SPLASH_SHADERS.length - 1).map((random) =>
        pickSplashShader(random, last)
      );

      expect(picks).not.toContain(last);
      expect(new Set(picks).size).toBe(SPLASH_SHADERS.length - 1);
    }
  });

  it('takes an unknown last shader as none', () => {
    expect(pickSplashShader(0, 'goneShader')).toBe(SPLASH_SHADERS[0]);
  });

  it('stays in range for a random number of 1', () => {
    expect(SPLASH_SHADERS).toContain(pickSplashShader(1, null));
  });
});

describe('loadSplashShader', () => {
  it('gives the ripple without loading the shaders entry', async () => {
    const importShaders = jest.fn(async () => shadersEntry);

    await expect(loadSplashShader('rippleShader', importShaders)).resolves.toBe(
      rippleShader
    );
    expect(importShaders).not.toHaveBeenCalled();
  });

  it('loads a built-in shader from the shaders entry', async () => {
    await expect(
      loadSplashShader('dataBusShader', async () => shadersEntry)
    ).resolves.toBe(shadersEntry.dataBusShader);
  });

  it('falls back to the ripple when the shaders entry fails to load', async () => {
    await expect(
      loadSplashShader('dataBusShader', () =>
        Promise.reject(new Error('offline'))
      )
    ).resolves.toBe(rippleShader);
  });
});
