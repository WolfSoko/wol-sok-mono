import { fakeWaveEnvironment } from './fake-wave-environment.mock';
import { fitPixelRatio, LoadingWave, MAX_CANVAS_PIXELS } from './loading-wave';
import {
  DEFAULT_LOADING_WAVE_OPTIONS,
  LoadingWaveOptions,
  resolveLoadingWaveOptions,
} from './loading-wave-options';
import { FADE_MS } from './wave-timeline';
import { rippleShader } from './webgl/shaders/ripple.shader';

function setUp(
  options: Partial<LoadingWaveOptions> = {},
  environment: Parameters<typeof fakeWaveEnvironment>[0] = {}
) {
  const fake = fakeWaveEnvironment(environment);
  const host = document.createElement('section');
  host.appendChild(document.createElement('p'));
  document.body.appendChild(host);
  const rendererChanges: (string | null)[] = [];
  const wave = new LoadingWave(
    host,
    resolveLoadingWaveOptions(DEFAULT_LOADING_WAVE_OPTIONS, options),
    fake.env,
    (kind) => rendererChanges.push(kind)
  );
  return { ...fake, host, wave, rendererChanges };
}

describe('LoadingWave', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('shows nothing before loading starts', () => {
    const { host, pendingFrames } = setUp();
    expect(host.querySelector('canvas')).toBeNull();
    expect(pendingFrames()).toBe(0);
  });

  it('lays a hidden canvas behind the content while loading', () => {
    const { host, wave, rendererChanges } = setUp();
    wave.setLoading(true);
    const canvas = host.lastElementChild as HTMLCanvasElement;
    expect(canvas.tagName).toBe('CANVAS');
    // the host's own nodes keep their place for hydration
    expect(host.firstElementChild?.tagName).toBe('P');
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
    expect(canvas.style.position).toBe('absolute');
    expect(canvas.style.zIndex).toBe('-1');
    expect(canvas.style.pointerEvents).toBe('none');
    // a rounded host (a button, a chip) clips the wave to its corners
    expect(canvas.style.borderRadius).toBe('inherit');
    expect(host.getAttribute('aria-busy')).toBe('true');
    expect(host.style.isolation).toBe('isolate');
    expect(rendererChanges).toEqual(['webgl']);
  });

  it('makes a static host relative, leaves a positioned one alone', () => {
    const first = setUp();
    first.wave.setLoading(true);
    expect(first.host.style.position).toBe('relative');

    const second = setUp();
    second.host.style.position = 'absolute';
    second.wave.setLoading(true);
    expect(second.host.style.position).toBe('absolute');
  });

  it('sizes the renderer to the host with the options', () => {
    const { wave, renderers, callbacks } = setUp({ dotSpacing: 12 });
    wave.setLoading(true);
    const [renderer] = renderers;
    expect(renderer.resize).toHaveBeenCalledWith(
      expect.objectContaining({ dotSpacing: 12 }),
      2
    );
    callbacks.resize.forEach((resize) => resize());
    expect(renderer.resize).toHaveBeenCalledTimes(2);
  });

  it('animates frame after frame while loading', () => {
    const { wave, renderers, advance } = setUp();
    wave.setLoading(true);
    advance(16);
    advance(FADE_MS);
    advance(16);
    const { frames } = renderers[0];
    expect(frames).toHaveLength(3);
    expect(frames[2]).toMatchObject({ wave: 1, dots: 1 });
    expect(frames[2].elapsedMs).toBeGreaterThan(frames[1].elapsedMs);
  });

  it("removes the canvas and frees the renderer after the fade with 'hide'", () => {
    const { host, wave, renderers, advance, observing, rendererChanges } =
      setUp();
    expect(observing()).toBe(0);
    wave.setLoading(true);
    advance(FADE_MS);
    wave.setLoading(false);
    expect(host.hasAttribute('aria-busy')).toBe(false);
    advance(FADE_MS / 2);
    expect(host.querySelector('canvas')).not.toBeNull();
    advance(FADE_MS);
    expect(host.querySelector('canvas')).toBeNull();
    expect(renderers[0].disposed).toBe(true);
    expect(host.style.position).toBe('');
    expect(host.style.isolation).toBe('');
    expect(rendererChanges).toEqual(['webgl', null]);
  });

  it("keeps the resting dots and stops the loop with 'keep'", () => {
    const fake = setUp({ afterLoading: 'keep' });
    fake.wave.setLoading(true);
    fake.advance(FADE_MS);
    fake.wave.setLoading(false);
    fake.advance(FADE_MS);
    expect(fake.host.querySelector('canvas')).not.toBeNull();
    expect(fake.renderers[0].frames.at(-1)).toMatchObject({ wave: 0, dots: 1 });
    expect(fake.pendingFrames()).toBe(0);
    // a resize redraws the resting dots once
    fake.callbacks.resize.forEach((resize) => resize());
    expect(fake.pendingFrames()).toBe(1);
    fake.advance(16);
    expect(fake.pendingFrames()).toBe(0);
  });

  it('pauses while off screen', () => {
    const { wave, advance, callbacks, renderers } = setUp();
    wave.setLoading(true);
    callbacks.visibility.forEach((change) => change(false));
    advance(100);
    expect(renderers[0].frames).toHaveLength(0);
    callbacks.visibility.forEach((change) => change(true));
    advance(16);
    expect(renderers[0].frames).toHaveLength(1);
  });

  it('draws no wave and stops once the dots are in with reduced motion', () => {
    const fake = setUp({}, { reducedMotion: true });
    fake.wave.setLoading(true);
    fake.advance(FADE_MS);
    expect(fake.renderers[0].frames.at(-1)).toMatchObject({ wave: 0, dots: 1 });
    expect(fake.pendingFrames()).toBe(0);
  });

  it('goes on with a 2D canvas when the GPU context is lost', () => {
    const { host, wave, renderers, chooseParams, rendererChanges, advance } =
      setUp();
    wave.setLoading(true);
    chooseParams[0].onContextLost();
    expect(chooseParams[1].preference).toBe('canvas');
    expect(renderers[0].disposed).toBe(true);
    expect(host.querySelectorAll('canvas')).toHaveLength(1);
    expect(host.querySelector('canvas')).toBe(renderers[1].canvas);
    expect(rendererChanges).toEqual(['webgl', 'canvas']);
    advance(16);
    expect(renderers[1].frames).toHaveLength(1);
  });

  it('recolours the dots when the theme changes', () => {
    const { wave, renderers, callbacks } = setUp();
    wave.setLoading(true);
    callbacks.theme.forEach((change) => change());
    expect(renderers[0].setLook).toHaveBeenCalledWith({
      color: { r: 1, g: 2, b: 3 },
    });
  });

  it('recolours the accent too when the theme changes', () => {
    const { wave, renderers, callbacks, colors } = setUp({
      accentColor: 'var(--accent)',
    });
    colors.set('var(--accent)', { r: 10, g: 20, b: 30 });
    wave.setLoading(true);
    colors.set('var(--accent)', { r: 200, g: 100, b: 0 });
    callbacks.theme.forEach((change) => change());
    expect(renderers[0].setLook).toHaveBeenLastCalledWith(
      expect.objectContaining({ accent: { r: 200, g: 100, b: 0 } })
    );
  });

  it('applies a new look, spacing and speed in place, without a new renderer', () => {
    const { wave, renderers } = setUp();
    wave.setLoading(true);
    wave.setOptions({
      ...DEFAULT_LOADING_WAVE_OPTIONS,
      dotSize: 3,
      dotSpacing: 40,
      sweepMs: 900,
    });
    expect(renderers).toHaveLength(1);
    expect(renderers[0].setLook).toHaveBeenCalledTimes(1);
    expect(renderers[0].resize).toHaveBeenLastCalledWith(
      expect.objectContaining({ dotSpacing: 40, dotSize: 3, sweepMs: 900 }),
      2
    );
  });

  it('makes the grid of a small host finer, unless autoscale is off', () => {
    const sizeHost = (host: HTMLElement) => {
      Object.defineProperty(host, 'clientWidth', { value: 120 });
      Object.defineProperty(host, 'clientHeight', { value: 36 });
    };
    const button = setUp();
    sizeHost(button.host);
    button.wave.setLoading(true);
    expect(button.renderers[0].resize).toHaveBeenLastCalledWith(
      expect.objectContaining({ dotSpacing: 6, dotSize: 1 }),
      2
    );

    const fixed = setUp({ autoscale: false });
    sizeHost(fixed.host);
    fixed.wave.setLoading(true);
    expect(fixed.renderers[0].resize).toHaveBeenLastCalledWith(
      expect.objectContaining({ dotSpacing: 28, dotSize: 1.5 }),
      2
    );
  });

  it("grows the wave from the host's middle with origin 'center'", () => {
    const { host, wave, renderers } = setUp({ origin: 'center' });
    Object.defineProperty(host, 'clientWidth', { value: 60 });
    Object.defineProperty(host, 'clientHeight', { value: 40 });
    wave.setLoading(true);
    expect(renderers[0].resize).toHaveBeenLastCalledWith(
      expect.objectContaining({ centerX: 30, centerY: 20, startRadius: 0 }),
      2
    );
  });

  it('draws with the ripple shader when none is set', () => {
    const { wave, chooseParams } = setUp({ shader: undefined });
    wave.setLoading(true);
    expect(chooseParams[0].shader).toBe(rippleShader);
  });

  it('resolves the accent colour inside the host, unset leaves it out', () => {
    const plain = setUp();
    plain.wave.setLoading(true);
    expect(plain.chooseParams[0].look.accent).toBeUndefined();
    const accented = setUp({ accentColor: 'var(--accent)' });
    accented.wave.setLoading(true);
    expect(accented.chooseParams[0].look.accent).toEqual({ r: 1, g: 2, b: 3 });
  });

  it("changes a shader's own uniforms in place, without a new renderer", () => {
    const shader = { fragment: 'custom', uniforms: { u_glow: 1 } };
    const { wave, renderers } = setUp({ shader });
    wave.setLoading(true);
    wave.setOptions({
      ...DEFAULT_LOADING_WAVE_OPTIONS,
      shader: { ...shader, uniforms: { u_glow: 2 } },
    });
    expect(renderers).toHaveLength(1);
    expect(renderers[0].setShaderUniforms).toHaveBeenLastCalledWith({
      u_glow: 2,
    });
  });

  it('starts over with a new renderer for another fragment', () => {
    const { wave, renderers, chooseParams } = setUp();
    wave.setLoading(true);
    const custom = { fragment: 'another' };
    wave.setOptions({ ...DEFAULT_LOADING_WAVE_OPTIONS, shader: custom });
    expect(renderers[0].disposed).toBe(true);
    expect(chooseParams[1].shader).toBe(custom);
  });

  it("frees the canvas at once when loading ends off screen with 'hide'", () => {
    const fake = setUp();
    fake.wave.setLoading(true);
    fake.callbacks.visibility.forEach((change) => change(false));
    fake.wave.setLoading(false);
    expect(fake.host.querySelector('canvas')).toBeNull();
    expect(fake.renderers[0].disposed).toBe(true);
    expect(fake.observing()).toBe(0);
  });

  it('starts over with a new renderer while loading', () => {
    const { host, wave, renderers } = setUp();
    wave.setLoading(true);
    wave.setOptions({ ...DEFAULT_LOADING_WAVE_OPTIONS, renderer: 'canvas' });
    expect(renderers[0].disposed).toBe(true);
    expect(renderers[1].kind).toBe('canvas');
    expect(host.querySelectorAll('canvas')).toHaveLength(1);
  });

  it("keeps resting dots across new 'keep' options, drops them for 'hide'", () => {
    const fake = setUp({ afterLoading: 'keep' });
    fake.wave.setLoading(true);
    fake.wave.setLoading(false);
    fake.advance(FADE_MS);
    fake.wave.setOptions({
      ...DEFAULT_LOADING_WAVE_OPTIONS,
      afterLoading: 'keep',
      dotSize: 3,
    });
    fake.advance(16);
    expect(fake.renderers).toHaveLength(1);
    expect(fake.renderers[0].frames.at(-1)).toMatchObject({ dots: 1 });
    fake.wave.setOptions(DEFAULT_LOADING_WAVE_OPTIONS);
    expect(fake.host.querySelector('canvas')).toBeNull();
  });

  it('cleans everything up on dispose', () => {
    const fake = setUp();
    fake.wave.setLoading(true);
    expect(fake.observing()).toBe(3);
    fake.wave.dispose();
    expect(fake.host.querySelector('canvas')).toBeNull();
    expect(fake.host.hasAttribute('aria-busy')).toBe(false);
    expect(fake.renderers[0].disposed).toBe(true);
    expect(fake.observing()).toBe(0);
    expect(fake.pendingFrames()).toBe(0);
  });

  it('shows nothing where not even a 2D canvas works', () => {
    const fake = setUp();
    fake.env.chooseRenderer = () => null;
    fake.wave.setLoading(true);
    expect(fake.host.querySelector('canvas')).toBeNull();
    expect(fake.host.getAttribute('aria-busy')).toBe('true');
  });
});

/** whether `promise` has resolved by the end of the current microtasks */
async function isResolved(promise: Promise<void>): Promise<boolean> {
  let resolved = false;
  void promise.then(() => (resolved = true));
  await Promise.resolve();
  await Promise.resolve();
  return resolved;
}

describe('LoadingWave.settled', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it("waits for the fade-out to remove the canvas with 'hide'", async () => {
    const { host, wave, advance } = setUp();
    wave.setLoading(true);
    const settled = wave.settled();
    advance(FADE_MS);
    expect(await isResolved(settled)).toBe(false);
    wave.setLoading(false);
    advance(FADE_MS / 2);
    expect(await isResolved(settled)).toBe(false);
    advance(FADE_MS);
    expect(host.querySelector('canvas')).toBeNull();
    expect(await isResolved(settled)).toBe(true);
  });

  it("waits for the dots to rest with 'keep'", async () => {
    const { wave, advance, renderers } = setUp({ afterLoading: 'keep' });
    wave.setLoading(true);
    advance(FADE_MS);
    wave.setLoading(false);
    const settled = wave.settled();
    advance(FADE_MS / 2);
    expect(await isResolved(settled)).toBe(false);
    advance(FADE_MS);
    expect(renderers[0].frames.at(-1)).toMatchObject({ wave: 0, dots: 1 });
    expect(await isResolved(settled)).toBe(true);
  });

  it("waits for the resting frame to be drawn with 'keep', not just the clock", async () => {
    const { wave, advance, renderers, env } = setUp({ afterLoading: 'keep' });
    wave.setLoading(true);
    advance(FADE_MS);
    wave.setLoading(false);
    advance(FADE_MS / 2);
    // the fade's time is over, but no frame has drawn its end yet
    const clock = env.now;
    env.now = () => clock() + FADE_MS;
    expect(await isResolved(wave.settled())).toBe(false);
    env.now = clock;
    advance(FADE_MS);
    expect(renderers[0].frames.at(-1)).toMatchObject({ wave: 0, dots: 1 });
    expect(await isResolved(wave.settled())).toBe(true);
  });

  it('stays pending when the context is lost without a 2D fallback while loading', async () => {
    const { wave, chooseParams, env, rendererChanges } = setUp();
    wave.setLoading(true);
    const settled = wave.settled();
    env.chooseRenderer = () => null;
    chooseParams[0].onContextLost();
    expect(rendererChanges).toEqual(['webgl', null]);
    expect(await isResolved(settled)).toBe(false);
    // nothing draws, so there is no fade to wait for
    wave.setLoading(false);
    expect(await isResolved(settled)).toBe(true);
  });

  it('resolves when the context is lost without a 2D fallback mid-fade', async () => {
    const { wave, chooseParams, env, advance } = setUp();
    wave.setLoading(true);
    advance(FADE_MS);
    wave.setLoading(false);
    const settled = wave.settled();
    env.chooseRenderer = () => null;
    chooseParams[0].onContextLost();
    expect(await isResolved(settled)).toBe(true);
  });

  it('resolves at once where nothing draws and loading has ended', async () => {
    const { wave, env } = setUp();
    expect(await isResolved(wave.settled())).toBe(true);
    env.chooseRenderer = () => null;
    wave.setLoading(true);
    expect(await isResolved(wave.settled())).toBe(false);
    wave.setLoading(false);
    expect(await isResolved(wave.settled())).toBe(true);
  });

  it('waits for the dots to fade out with reduced motion', async () => {
    const { host, wave, advance } = setUp({}, { reducedMotion: true });
    wave.setLoading(true);
    advance(FADE_MS);
    wave.setLoading(false);
    const settled = wave.settled();
    advance(FADE_MS / 2);
    expect(await isResolved(settled)).toBe(false);
    advance(FADE_MS);
    expect(host.querySelector('canvas')).toBeNull();
    expect(await isResolved(settled)).toBe(true);
  });

  it('resolves on dispose', async () => {
    const { wave } = setUp();
    wave.setLoading(true);
    const settled = wave.settled();
    wave.dispose();
    expect(await isResolved(settled)).toBe(true);
    // asked after dispose while it was still loading
    expect(await isResolved(wave.settled())).toBe(true);
  });

  it("frees the canvas and resolves when the host leaves the screen mid-fade with 'hide'", async () => {
    const { host, wave, advance, callbacks, observing } = setUp();
    wave.setLoading(true);
    advance(FADE_MS);
    wave.setLoading(false);
    const settled = wave.settled();
    callbacks.visibility.forEach((change) => change(false));
    expect(host.querySelector('canvas')).toBeNull();
    expect(observing()).toBe(0);
    expect(await isResolved(settled)).toBe(true);
  });

  it("resolves when the host leaves the screen mid-fade with 'keep'", async () => {
    const { host, wave, advance, callbacks } = setUp({ afterLoading: 'keep' });
    wave.setLoading(true);
    advance(FADE_MS);
    wave.setLoading(false);
    const settled = wave.settled();
    callbacks.visibility.forEach((change) => change(false));
    expect(host.querySelector('canvas')).not.toBeNull();
    expect(await isResolved(settled)).toBe(true);
    // asked again off screen, it does not wait for the host to come back
    expect(await isResolved(wave.settled())).toBe(true);
  });

  it('waits through a restart by new options while loading', async () => {
    const { wave, advance } = setUp();
    wave.setLoading(true);
    const settled = wave.settled();
    wave.setOptions({ ...DEFAULT_LOADING_WAVE_OPTIONS, renderer: 'canvas' });
    expect(await isResolved(settled)).toBe(false);
    wave.setLoading(false);
    advance(FADE_MS);
    advance(16);
    expect(await isResolved(settled)).toBe(true);
  });

  it.each(['hide', 'keep'] as const)(
    "resolves when new options restart a fading wave with '%s'",
    async (afterLoading) => {
      const { wave, advance } = setUp({ afterLoading });
      wave.setLoading(true);
      advance(FADE_MS);
      wave.setLoading(false);
      const settled = wave.settled();
      wave.setOptions({
        ...DEFAULT_LOADING_WAVE_OPTIONS,
        afterLoading,
        renderer: 'canvas',
      });
      expect(await isResolved(settled)).toBe(true);
    }
  );

  it('keeps waiting for the next fade-out when loading starts again mid-fade', async () => {
    const { wave, advance } = setUp();
    wave.setLoading(true);
    advance(FADE_MS);
    wave.setLoading(false);
    const settled = wave.settled();
    advance(FADE_MS / 2);
    wave.setLoading(true);
    advance(FADE_MS);
    expect(await isResolved(settled)).toBe(false);
    wave.setLoading(false);
    advance(FADE_MS);
    advance(16);
    expect(await isResolved(settled)).toBe(true);
  });
});

describe('fitPixelRatio', () => {
  it('keeps the pixel ratio of a host of usual size', () => {
    expect(fitPixelRatio(1200, 800, 2)).toBe(2);
  });

  it('lowers it so a tall host stays within the pixel budget', () => {
    const ratio = fitPixelRatio(1500, 6000, 2);
    expect(ratio).toBeLessThan(1);
    expect(1500 * 6000 * ratio * ratio).toBeCloseTo(MAX_CANVAS_PIXELS, 0);
  });

  it('keeps it for an empty host', () => {
    expect(fitPixelRatio(0, 0, 2)).toBe(2);
  });
});
