import {
  DEFAULT_LOADING_WAVE_OPTIONS,
  loadingWaveSpinnerOptions,
  resolveLoadingWaveOptions,
} from './loading-wave-options';

describe('loading wave options', () => {
  it('lets per-element options win over the defaults', () => {
    const defaults = resolveLoadingWaveOptions(DEFAULT_LOADING_WAVE_OPTIONS, {
      dotSpacing: 40,
    });
    expect(
      resolveLoadingWaveOptions(defaults, { dotSpacing: 12, sweepMs: 900 })
    ).toEqual({
      ...DEFAULT_LOADING_WAVE_OPTIONS,
      dotSpacing: 12,
      sweepMs: 900,
    });
  });

  it('ignores undefined overrides', () => {
    expect(
      resolveLoadingWaveOptions(DEFAULT_LOADING_WAVE_OPTIONS, {
        renderer: undefined,
      })
    ).toEqual(DEFAULT_LOADING_WAVE_OPTIONS);
  });

  it.each([0, -3, Number.NaN, Number.POSITIVE_INFINITY])(
    'replaces the size or duration %p by the default',
    (bad) => {
      expect(
        resolveLoadingWaveOptions(DEFAULT_LOADING_WAVE_OPTIONS, {
          dotSpacing: bad,
          dotSize: bad,
          sweepMs: bad,
        })
      ).toEqual(DEFAULT_LOADING_WAVE_OPTIONS);
    }
  );

  it.each([
    [-0.5, 0],
    [0.3, 0.3],
    [7, 1],
    [Number.NaN, 0.5],
    [Number.NEGATIVE_INFINITY, 0.5],
  ])('resolves the front roundness %p to %p', (asked, resolved) => {
    expect(
      resolveLoadingWaveOptions(DEFAULT_LOADING_WAVE_OPTIONS, {
        frontRoundness: asked,
      }).frontRoundness
    ).toBe(resolved);
  });

  it.each([true, false, 0.5, 2])('keeps autoscale %p', (autoscale) => {
    expect(
      resolveLoadingWaveOptions(DEFAULT_LOADING_WAVE_OPTIONS, { autoscale })
        .autoscale
    ).toBe(autoscale);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'replaces the autoscale factor %p by the default',
    (autoscale) => {
      expect(
        resolveLoadingWaveOptions(DEFAULT_LOADING_WAVE_OPTIONS, { autoscale })
          .autoscale
      ).toBe(true);
      const fixed = { ...DEFAULT_LOADING_WAVE_OPTIONS, autoscale: false };
      expect(resolveLoadingWaveOptions(fixed, { autoscale }).autoscale).toBe(
        false
      );
    }
  );

  it('fills autoscale of defaults built without it with true', () => {
    const { autoscale, ...withoutAutoscale } = DEFAULT_LOADING_WAVE_OPTIONS;
    expect(autoscale).toBe(true);
    expect(resolveLoadingWaveOptions(withoutAutoscale).autoscale).toBe(true);
  });

  it.each(['left', 'center', 'rotate'] as const)(
    'keeps the origin %p',
    (origin) => {
      expect(
        resolveLoadingWaveOptions(DEFAULT_LOADING_WAVE_OPTIONS, { origin })
          .origin
      ).toBe(origin);
    }
  );

  it("fills the origin of defaults built without it with 'left'", () => {
    const { origin, ...withoutOrigin } = DEFAULT_LOADING_WAVE_OPTIONS;
    expect(origin).toBe('left');
    expect(resolveLoadingWaveOptions(withoutOrigin).origin).toBe('left');
  });

  it('fills the front roundness of defaults built without it', () => {
    const { frontRoundness, ...withoutRoundness } =
      DEFAULT_LOADING_WAVE_OPTIONS;
    expect(frontRoundness).toBe(0.5);
    expect(resolveLoadingWaveOptions(withoutRoundness).frontRoundness).toBe(
      0.5
    );
  });
});

describe('loadingWaveSpinnerOptions', () => {
  it('ripples from the middle, a little quicker than the sweep', () => {
    expect(loadingWaveSpinnerOptions()).toEqual({
      origin: 'center',
      sweepMs: 1200,
    });
  });

  it('lays the given options over the ripple', () => {
    expect(
      loadingWaveSpinnerOptions({ origin: 'rotate', color: 'red' })
    ).toEqual({ origin: 'rotate', sweepMs: 1200, color: 'red' });
  });

  it("keeps the ripple's values where an option is undefined", () => {
    expect(
      loadingWaveSpinnerOptions({ origin: undefined, sweepMs: undefined })
    ).toEqual({ origin: 'center', sweepMs: 1200 });
  });
});
