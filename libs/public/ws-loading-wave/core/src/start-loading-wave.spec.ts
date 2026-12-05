import { fakeWaveEnvironment } from './fake-wave-environment.mock';
import type { LoadingWaveOptions } from './loading-wave-options';
import type { WaveRendererKind } from './renderer';
import { startLoadingWave } from './start-loading-wave';
import { FADE_MS } from './wave-timeline';

function setUp(options?: Partial<LoadingWaveOptions>) {
  const fake = fakeWaveEnvironment();
  const host = document.createElement('div');
  document.body.appendChild(host);
  const rendererChanges: (WaveRendererKind | null)[] = [];
  const wave = startLoadingWave(host, options, {
    environment: fake.env,
    onRendererChange: (kind) => rendererChanges.push(kind),
  });
  return { ...fake, host, wave, rendererChanges };
}

describe('startLoadingWave', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('starts the wave behind the host at once', () => {
    const { host, wave, chooseParams, pendingFrames } = setUp();
    expect(host.querySelector('canvas')).not.toBeNull();
    expect(host.getAttribute('aria-busy')).toBe('true');
    expect(wave.activeRenderer()).toBe('webgl');
    expect(chooseParams[0].preference).toBe('auto');
    expect(pendingFrames()).toBe(1);
  });

  it('runs with the defaults laid under the given options', () => {
    const { renderers } = setUp({
      dotSpacing: 12,
      autoscale: false,
      renderer: 'canvas',
    });
    const [renderer] = renderers;
    expect(renderer.kind).toBe('canvas');
    expect(renderer.resize).toHaveBeenCalledWith(
      expect.objectContaining({ dotSpacing: 12 }),
      expect.any(Number)
    );
  });

  it('fades out and removes the canvas once loading ended', () => {
    const { host, wave, advance, rendererChanges } = setUp();
    wave.setLoading(false);
    expect(host.hasAttribute('aria-busy')).toBe(false);
    advance(FADE_MS + 1);
    advance(16);
    expect(host.querySelector('canvas')).toBeNull();
    expect(wave.activeRenderer()).toBeNull();
    expect(rendererChanges).toEqual(['webgl', null]);
  });

  it('tells when the fade-out has finished', async () => {
    const { host, wave, advance } = setUp();
    let settled = false;
    void wave.settled().then(() => (settled = true));
    wave.setLoading(false);
    advance(FADE_MS / 2);
    await Promise.resolve();
    expect(settled).toBe(false);
    advance(FADE_MS);
    await Promise.resolve();
    expect(host.querySelector('canvas')).toBeNull();
    expect(settled).toBe(true);
  });

  it('keeps the resting dots with afterLoading keep', () => {
    const { host, wave, advance } = setUp({ afterLoading: 'keep' });
    wave.setLoading(false);
    advance(FADE_MS + 1);
    advance(16);
    expect(host.querySelector('canvas')).not.toBeNull();
    expect(wave.activeRenderer()).toBe('webgl');
  });

  it('starts again after loading ended', () => {
    const { host, wave, advance } = setUp();
    wave.setLoading(false);
    advance(FADE_MS + 1);
    advance(16);
    wave.setLoading(true);
    expect(host.querySelector('canvas')).not.toBeNull();
    expect(host.getAttribute('aria-busy')).toBe('true');
  });

  it('applies new options over the defaults, not over the old ones', () => {
    const { wave, renderers, rendererChanges } = setUp({
      dotSpacing: 12,
      autoscale: false,
    });
    wave.setOptions({ renderer: 'canvas', autoscale: false });
    expect(renderers.map((renderer) => renderer.kind)).toEqual([
      'webgl',
      'canvas',
    ]);
    expect(renderers[1].resize).toHaveBeenCalledWith(
      expect.objectContaining({ dotSpacing: 28 }),
      expect.any(Number)
    );
    expect(wave.activeRenderer()).toBe('canvas');
    expect(rendererChanges).toEqual(['webgl', null, 'canvas']);
  });

  it('removes canvas, busy state and observers on dispose', () => {
    const { host, wave, observing, pendingFrames } = setUp();
    wave.dispose();
    expect(host.querySelector('canvas')).toBeNull();
    expect(host.hasAttribute('aria-busy')).toBe(false);
    expect(observing()).toBe(0);
    expect(pendingFrames()).toBe(0);
    expect(wave.activeRenderer()).toBeNull();
  });

  it('starts and cleans up although the renderer hook throws', () => {
    const fake = fakeWaveEnvironment();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const report = jest.fn();
    const original = globalThis.reportError;
    globalThis.reportError = report;
    try {
      const wave = startLoadingWave(host, undefined, {
        environment: fake.env,
        onRendererChange: () => {
          throw new Error('hook failed');
        },
      });
      expect(wave.activeRenderer()).toBe('webgl');
      wave.dispose();
      expect(host.querySelector('canvas')).toBeNull();
      expect(host.hasAttribute('aria-busy')).toBe(false);
      expect(host.style.isolation).toBe('');
      expect(fake.observing()).toBe(0);
      expect(report).toHaveBeenCalledTimes(2);
      expect(report).toHaveBeenCalledWith(new Error('hook failed'));
    } finally {
      globalThis.reportError = original;
    }
  });

  it("runs on the host's window without an environment", () => {
    // jsdom draws neither WebGL nor 2D: the wave shows nothing, quietly
    const host = document.createElement('div');
    document.body.appendChild(host);
    const wave = startLoadingWave(host);
    expect(host.getAttribute('aria-busy')).toBe('true');
    expect(wave.activeRenderer()).toBeNull();
    expect(() => wave.dispose()).not.toThrow();
    expect(host.hasAttribute('aria-busy')).toBe(false);
  });
});
