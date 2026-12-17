import { DebugElement } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatButtonToggleGroup } from '@angular/material/button-toggle';
import {
  MatChipListbox,
  MatChipListboxChange,
  MatChipOption,
} from '@angular/material/chips';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { By } from '@angular/platform-browser';
import {
  LoadingWaveDirective,
  LoadingWaveSpinnerComponent,
  rippleShader,
} from '@wolsok/loading-wave';
import { CodeEditorComponent } from '@wolsok/ui-kit/code-editor';
import {
  circuitTracesShader,
  dataBusShader,
  dieScanShader,
  signalTraceShader,
  sparkFrontShader,
} from '@wolsok/loading-wave/shaders';
import { COLOR_CHOICES } from './color-choices';
import { CUSTOM_SHADER_EXAMPLE } from './custom-shader-example';
import { EXAMPLE_SHADERS } from './example-shaders';
import { LoadingWavePlaygroundComponent } from './loading-wave-playground.component';
import { CUSTOM_PICK, SHADER_CHOICES } from './shader-choices';
import { VARIANT_CYCLE_MS } from './variant-cycle';

describe('LoadingWavePlaygroundComponent', () => {
  // jsdom draws nothing; without the stub it logs "not implemented" each time
  beforeEach(() =>
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  );
  afterEach(() => jest.restoreAllMocks());

  async function render() {
    TestBed.configureTestingModule({
      imports: [LoadingWavePlaygroundComponent],
    });
    const fixture = TestBed.createComponent(LoadingWavePlaygroundComponent);
    await fixture.whenStable();
    const wavesOf = (elements: DebugElement[]) =>
      elements.map((element) => element.injector.get(LoadingWaveDirective));
    // the two stages, the shader stage first
    const waves = wavesOf(fixture.debugElement.queryAll(By.css('.stage')));
    const smallWaves = wavesOf(
      fixture.debugElement
        .query(By.css('[data-testid="small-elements"]'))
        .queryAll(By.directive(LoadingWaveDirective))
    );
    return { fixture, waves, smallWaves };
  }

  type Fixture = Awaited<ReturnType<typeof render>>['fixture'];

  /** the options each stage gets: the shader stage's first */
  const stageOptions = (waves: LoadingWaveDirective[]) =>
    waves.map((wave) => wave.wsLoadingWaveOptions());

  function pickToggle(fixture: Fixture, testId: string, value: unknown) {
    byTestId(fixture, testId)
      .injector.get(MatButtonToggleGroup)
      .change.emit({ value, source: null as never });
  }

  /** an element of the page by its `data-testid` */
  const byTestId = (fixture: Fixture, testId: string): DebugElement =>
    fixture.debugElement.query(By.css(`[data-testid="${testId}"]`));

  /** picks a chip of a colour row by its id */
  function pickColor(fixture: Fixture, testId: string, id: string) {
    const listbox = byTestId(fixture, testId)
      .query(By.directive(MatChipListbox))
      .injector.get(MatChipListbox);
    listbox.change.emit(new MatChipListboxChange(listbox, id));
  }

  function pickShader(fixture: Fixture, value: string) {
    const listbox = byTestId(fixture, 'variant').injector.get(MatChipListbox);
    listbox.change.emit(new MatChipListboxChange(listbox, value));
  }

  function variantChips(fixture: Fixture): MatChipOption[] {
    return byTestId(fixture, 'variant')
      .queryAll(By.directive(MatChipOption))
      .map((chip) => chip.injector.get(MatChipOption));
  }

  function setCycle(fixture: Fixture, checked: boolean) {
    byTestId(fixture, 'cycle').triggerEventHandler('change', { checked });
  }

  const cycleToggle = (fixture: Fixture): MatSlideToggle =>
    byTestId(fixture, 'cycle').injector.get(MatSlideToggle);

  it('offers every variant at the top of the page, Ripple picked', async () => {
    const { fixture } = await render();
    const header = fixture.debugElement.query(
      By.css('[data-testid="variants"]')
    );
    // the header card is the page's first element, above options and stages
    expect(fixture.nativeElement.firstElementChild).toBe(header.nativeElement);
    expect(header.query(By.css('[data-testid="cycle"]'))).not.toBeNull();

    const chips = variantChips(fixture);
    expect(chips.map((chip) => chip.value)).toEqual([
      ...SHADER_CHOICES.map((choice) => choice.name),
      CUSTOM_PICK,
    ]);
    expect(
      chips.filter((chip) => chip.selected).map((chip) => chip.value)
    ).toEqual(['rippleShader']);
    expect(cycleToggle(fixture).checked).toBe(false);
  });

  it('keeps the picked variant when its chip is clicked again', async () => {
    const { fixture, waves } = await render();
    pickShader(fixture, 'dieScanShader');
    await fixture.whenStable();
    const picked = () =>
      fixture.debugElement.queryAll(
        By.css('[data-testid="variant"] [role="option"][aria-selected="true"]')
      );
    expect(
      picked().map((chip) => chip.nativeElement.textContent.trim())
    ).toEqual(['Die scan']);

    picked()[0].nativeElement.click();
    await fixture.whenStable();

    expect(
      picked().map((chip) => chip.nativeElement.textContent.trim())
    ).toEqual(['Die scan']);
    expect(stageOptions(waves)[0]?.shader).toBe(dieScanShader);
  });

  it('puts the small elements above the two stages', async () => {
    const { fixture } = await render();
    const order = [
      ...fixture.nativeElement.querySelectorAll(
        '[data-testid="small-elements"], .stage'
      ),
    ].map((element: Element) => element.getAttribute('data-testid'));
    expect(order).toEqual(['small-elements', 'gpu-stage', 'canvas-stage']);
  });

  describe('cycling the variants', () => {
    afterEach(() => jest.useRealTimers());

    /**
     * renders with real timers, then fakes them: the zoneless scheduler's own
     * timer would never fire under fake ones, so `settle` renders by hand
     */
    async function renderWithFakeTimers() {
      const rendered = await render();
      jest.useFakeTimers();
      return rendered;
    }

    /** runs the effects (the cycle's timer among them) and renders */
    const settle = () => TestBed.tick();

    /** lets the cycle's timer run for the given time and renders */
    async function wait(ms: number) {
      await jest.advanceTimersByTimeAsync(ms);
      settle();
    }

    const gpuShader = (waves: LoadingWaveDirective[]) =>
      stageOptions(waves)[0]?.shader;

    it('stays on the picked variant while the toggle is off', async () => {
      const { waves } = await renderWithFakeTimers();

      await wait(VARIANT_CYCLE_MS * 3);

      expect(gpuShader(waves)).toBe(rippleShader);
    });

    it('shows the next shader every interval while on, and the first after the last', async () => {
      const { fixture, waves } = await renderWithFakeTimers();
      setCycle(fixture, true);
      settle();

      await wait(VARIANT_CYCLE_MS - 1);
      expect(gpuShader(waves)).toBe(rippleShader);
      await wait(1);
      expect(gpuShader(waves)).toBe(circuitTracesShader);
      expect(
        variantChips(fixture)
          .filter((chip) => chip.selected)
          .map((chip) => chip.value)
      ).toEqual(['circuitTracesShader']);

      for (const shader of [
        dataBusShader,
        dieScanShader,
        signalTraceShader,
        sparkFrontShader,
        ...EXAMPLE_SHADERS.map((example) => example.shader),
        rippleShader,
      ]) {
        await wait(VARIANT_CYCLE_MS);
        expect(gpuShader(waves)).toBe(shader);
      }

      setCycle(fixture, false);
      await wait(VARIANT_CYCLE_MS * 2);
      expect(gpuShader(waves)).toBe(rippleShader);
    });

    it('shows a variant picked by hand for a full interval', async () => {
      const { fixture, waves } = await renderWithFakeTimers();
      setCycle(fixture, true);
      await wait(VARIANT_CYCLE_MS - 1000);

      pickShader(fixture, 'signalTraceShader');
      await wait(VARIANT_CYCLE_MS - 1);
      expect(gpuShader(waves)).toBe(signalTraceShader);
      await wait(1);
      expect(gpuShader(waves)).toBe(sparkFrontShader);
    });

    it('stops cycling once Custom is picked, so the editor stays', async () => {
      const { fixture, waves } = await renderWithFakeTimers();
      setCycle(fixture, true);
      settle();

      pickShader(fixture, CUSTOM_PICK);
      await wait(VARIANT_CYCLE_MS * 2);

      expect(cycleToggle(fixture).checked).toBe(false);
      expect(gpuShader(waves)).toEqual({ fragment: CUSTOM_SHADER_EXAMPLE });
      expect(
        fixture.debugElement.query(By.css('[data-testid="shader-editor"]'))
      ).not.toBeNull();
    });

    it('moves from Custom to the first shader when switched on there', async () => {
      const { fixture, waves } = await renderWithFakeTimers();
      pickShader(fixture, CUSTOM_PICK);
      settle();

      setCycle(fixture, true);
      await wait(VARIANT_CYCLE_MS);

      expect(gpuShader(waves)).toBe(rippleShader);
    });
  });

  it('starts loading with the defaults on both stages', async () => {
    const { waves } = await render();

    expect(waves).toHaveLength(2);
    expect(waves.map((wave) => wave.wsLoadingWave())).toEqual([true, true]);
    expect(waves.map((wave) => wave.wsLoadingWaveOptions())).toEqual([
      expect.objectContaining({ renderer: 'webgl', afterLoading: 'hide' }),
      expect.objectContaining({ renderer: 'canvas', afterLoading: 'hide' }),
    ]);
  });

  it('stops loading on both stages with the toggle', async () => {
    const { fixture, waves } = await render();

    fixture.debugElement
      .query(By.css('[data-testid="loading"]'))
      .triggerEventHandler('change', { checked: false });
    await fixture.whenStable();

    expect(waves.map((wave) => wave.wsLoadingWave())).toEqual([false, false]);
  });

  it('passes the chosen options to both stages and shows them', async () => {
    const { fixture, waves } = await render();

    pickToggle(fixture, 'after-loading', 'keep');
    fixture.debugElement
      .query(By.css('[data-testid="spacing"]'))
      .triggerEventHandler('valueChange', 40);
    await fixture.whenStable();

    for (const wave of waves) {
      expect(wave.wsLoadingWaveOptions()).toEqual(
        expect.objectContaining({ afterLoading: 'keep', dotSpacing: 40 })
      );
    }
    const shown = fixture.debugElement.query(By.css('[data-testid="options"]'))
      .nativeElement.textContent;
    expect(JSON.parse(shown)).toEqual(
      expect.objectContaining({ afterLoading: 'keep', dotSpacing: 40 })
    );
  });

  it('names what draws each stage', async () => {
    const { fixture } = await render();
    const text = (testId: string) =>
      fixture.debugElement
        .query(By.css(`[data-testid="${testId}"]`))
        .nativeElement.textContent.trim();

    // no WebGL and no 2D canvas: nothing draws
    expect(text('gpu-renderer')).toBe('drawn by: nothing');
    expect(text('canvas-renderer')).toBe('drawn by: nothing');
  });

  it('draws the shader stage with the ripple shader, the canvas stage without one', async () => {
    const { waves } = await render();
    const [gpu, canvas] = stageOptions(waves);
    expect(gpu?.shader).toBe(rippleShader);
    expect(canvas?.shader).toBeUndefined();
  });

  it('passes the front roundness and the accent colour to both stages', async () => {
    const { fixture, waves } = await render();

    fixture.debugElement
      .query(By.css('[data-testid="roundness"]'))
      .triggerEventHandler('valueChange', 0.9);
    pickColor(fixture, 'accent', 'tertiary');
    await fixture.whenStable();

    for (const options of stageOptions(waves)) {
      expect(options).toEqual(
        expect.objectContaining({
          frontRoundness: 0.9,
          accentColor: 'var(--mat-sys-tertiary)',
        })
      );
    }
  });

  it('passes the autoscale choice and the origin to both stages and shows them', async () => {
    const { fixture, waves } = await render();
    expect(stageOptions(waves)[0]).toEqual(
      expect.objectContaining({ autoscale: true, origin: 'left' })
    );

    pickToggle(fixture, 'autoscale', 0.5);
    pickToggle(fixture, 'origin', 'center');
    await fixture.whenStable();

    for (const options of stageOptions(waves)) {
      expect(options).toEqual(
        expect.objectContaining({ autoscale: 0.5, origin: 'center' })
      );
    }
    const shown = fixture.debugElement.query(By.css('[data-testid="options"]'))
      .nativeElement.textContent;
    expect(JSON.parse(shown)).toEqual(
      expect.objectContaining({ autoscale: 0.5, origin: 'center' })
    );
  });

  it('offers every origin, rotate included', async () => {
    const { fixture } = await render();
    const values = fixture.debugElement
      .query(By.css('[data-testid="origin"]'))
      .queryAll(By.css('mat-button-toggle'))
      .map((toggle) => toggle.componentInstance.value);
    expect(values).toEqual(['left', 'center', 'rotate']);
  });

  it('offers autoscale on, off and halved', async () => {
    const { fixture } = await render();
    expect(
      fixture.componentInstance['autoscaleChoices'].map(
        (choice) => choice.value
      )
    ).toEqual([true, false, 0.5]);
  });

  it('lays the wave on small elements too, with the options and shader of the stage', async () => {
    const { fixture, smallWaves } = await render();
    const card = fixture.debugElement.query(
      By.css('[data-testid="small-elements"]')
    );
    expect(card.queryAll(By.css('button'))).toHaveLength(3);
    expect(card.queryAll(By.css('mat-chip'))).toHaveLength(1);
    expect(smallWaves).toHaveLength(7);

    pickToggle(fixture, 'autoscale', false);
    pickShader(fixture, 'dataBusShader');
    await fixture.whenStable();

    for (const wave of smallWaves.slice(0, 4)) {
      expect(wave.wsLoadingWave()).toBe(true);
      expect(wave.wsLoadingWaveOptions()).toEqual(
        expect.objectContaining({
          autoscale: false,
          renderer: 'auto',
          shader: dataBusShader,
        })
      );
    }
  });

  it('shows spinners of 24, 40 and 64 px while loading, with the playground options', async () => {
    const { fixture } = await render();
    const spinners = () =>
      fixture.debugElement
        .queryAll(By.directive(LoadingWaveSpinnerComponent))
        .map((element) => element.injector.get(LoadingWaveSpinnerComponent));
    expect(spinners().map((spinner) => spinner.diameter())).toEqual([
      24, 40, 64,
    ]);

    pickToggle(fixture, 'autoscale', 0.5);
    await fixture.whenStable();
    for (const spinner of spinners()) {
      expect(spinner.options()).toEqual(
        expect.objectContaining({ autoscale: 0.5, renderer: 'auto' })
      );
      // the spinners move as the spinner motion says, not as the stages
      expect(spinner.options()?.origin).toBe('center');
    }

    pickToggle(fixture, 'spinner-motion', 'rotate');
    await fixture.whenStable();
    for (const spinner of spinners()) {
      expect(spinner.options()?.origin).toBe('rotate');
    }

    fixture.debugElement
      .query(By.css('[data-testid="loading"]'))
      .triggerEventHandler('change', { checked: false });
    await fixture.whenStable();
    expect(spinners()).toEqual([]);
  });

  it('passes a picked colour and accent to every wave and shows them', async () => {
    const { fixture, waves, smallWaves } = await render();
    const teal = COLOR_CHOICES.find((choice) => choice.id === 'teal')?.value;
    const error = 'var(--mat-sys-error)';

    pickColor(fixture, 'color', 'teal');
    pickColor(fixture, 'accent', 'error');
    await fixture.whenStable();

    const spinnerOptions = fixture.debugElement
      .queryAll(By.directive(LoadingWaveSpinnerComponent))
      .map((spinner) =>
        spinner.injector.get(LoadingWaveSpinnerComponent).options()
      );
    for (const options of [
      ...stageOptions(waves),
      ...stageOptions(smallWaves),
      ...spinnerOptions,
    ]) {
      expect(options).toEqual(
        expect.objectContaining({ color: teal, accentColor: error })
      );
    }
    const shown = JSON.parse(
      byTestId(fixture, 'options').nativeElement.textContent
    );
    expect(shown).toEqual(
      expect.objectContaining({ color: teal, accentColor: error })
    );
  });

  it('passes the custom colour typed into a colour row to every wave', async () => {
    const { fixture, waves, smallWaves } = await render();
    const input: HTMLInputElement = byTestId(fixture, 'color').query(
      By.css('input[type="color"]')
    ).nativeElement;

    input.value = '#123456';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    const spinnerOptions = fixture.debugElement
      .queryAll(By.directive(LoadingWaveSpinnerComponent))
      .map((spinner) =>
        spinner.injector.get(LoadingWaveSpinnerComponent).options()
      );
    for (const options of [
      ...stageOptions(waves),
      ...stageOptions(smallWaves),
      ...spinnerOptions,
    ]) {
      expect(options?.color).toBe('#123456');
    }
  });

  it('opens the code editor wide and with room once Custom is picked', async () => {
    const { fixture } = await render();
    const editorCard = () =>
      fixture.debugElement.query(By.css('[data-testid="shader-editor"]'));
    expect(editorCard()).toBeNull();

    pickShader(fixture, 'custom');
    await fixture.whenStable();

    const editor = editorCard()
      .query(By.directive(CodeEditorComponent))
      .injector.get(CodeEditorComponent);
    expect(editor.code()).toBe(CUSTOM_SHADER_EXAMPLE);
    expect(editor.mode()).toBe('glsl');
    expect(editor.minLines()).toBeGreaterThanOrEqual(30);
    // "Apply" takes what was typed, however fast
    expect(editor.changeDebounceMs()).toBe(0);
  });

  it('draws a custom fragment on the shader stage once applied', async () => {
    const { fixture, waves } = await render();

    pickShader(fixture, 'custom');
    await fixture.whenStable();
    expect(stageOptions(waves)[0]?.shader).toEqual({
      fragment: CUSTOM_SHADER_EXAMPLE,
    });

    fixture.debugElement
      .query(By.directive(CodeEditorComponent))
      .injector.get(CodeEditorComponent)
      .codeChange.emit('vec4 wsShade(vec2 p) { return vec4(1.0); }');
    await fixture.whenStable();
    // typing alone does not recompile on every key
    expect(stageOptions(waves)[0]?.shader).toEqual({
      fragment: CUSTOM_SHADER_EXAMPLE,
    });

    fixture.debugElement
      .query(By.css('[data-testid="apply-fragment"]'))
      .triggerEventHandler('click');
    await fixture.whenStable();
    expect(stageOptions(waves)[0]?.shader).toEqual({
      fragment: 'vec4 wsShade(vec2 p) { return vec4(1.0); }',
    });
    expect(stageOptions(waves)[1]?.shader).toBeUndefined();
  });

  it('shows options to copy as valid JSON, and the shader apart from them', async () => {
    const { fixture } = await render();
    const text = (testId: string): string =>
      fixture.debugElement.query(By.css(`[data-testid="${testId}"]`))
        .nativeElement.textContent;
    expect(JSON.parse(text('options'))).not.toHaveProperty('shader');
    expect(text('shader-option')).toContain('shader: rippleShader');
    expect(text('shader-option')).not.toContain('wsShade');

    pickShader(fixture, 'custom');
    await fixture.whenStable();
    const custom = /^shader: \{ fragment: (.*) \}$/s.exec(
      text('shader-option')
    );
    // the applied fragment itself, as a string literal to paste
    expect(JSON.parse(custom?.[1] ?? 'null')).toBe(CUSTOM_SHADER_EXAMPLE);
  });

  it.each([
    ['circuitTracesShader', circuitTracesShader],
    ['dataBusShader', dataBusShader],
    ['dieScanShader', dieScanShader],
    ['signalTraceShader', signalTraceShader],
    ['sparkFrontShader', sparkFrontShader],
  ])('draws the shader stage with %s once picked', async (name, shader) => {
    const { fixture, waves } = await render();

    pickShader(fixture, name);
    await fixture.whenStable();

    expect(stageOptions(waves)[0]?.shader).toBe(shader);
    expect(stageOptions(waves)[1]?.shader).toBeUndefined();
    const shown = fixture.debugElement.query(
      By.css('[data-testid="shader-option"]')
    ).nativeElement.textContent;
    expect(shown).toBe(
      `shader: ${name} (import { ${name} } from '@wolsok/loading-wave/shaders')`
    );
  });

  describe.each(EXAMPLE_SHADERS)('the example $label', (example) => {
    const shown = (fixture: Fixture, testId: string) =>
      byTestId(fixture, testId).nativeElement.textContent;

    it('draws the shader stage and the small elements once picked, and shows its fragment', async () => {
      const { fixture, waves, smallWaves } = await render();

      pickShader(fixture, example.name);
      await fixture.whenStable();

      expect(stageOptions(waves)[0]?.shader).toBe(example.shader);
      expect(stageOptions(waves)[1]?.shader).toBeUndefined();
      for (const options of stageOptions(smallWaves)) {
        expect(options?.shader).toBe(example.shader);
      }
      const literal = /^shader: \{ fragment: (.*) \}$/s.exec(
        shown(fixture, 'shader-option')
      );
      expect(JSON.parse(literal?.[1] ?? 'null')).toBe(example.shader.fragment);
    });

    it('opens in the custom editor with "Edit in Custom"', async () => {
      const { fixture, waves } = await render();
      pickShader(fixture, example.name);
      await fixture.whenStable();

      byTestId(fixture, 'edit-example').triggerEventHandler('click');
      await fixture.whenStable();

      expect(
        variantChips(fixture)
          .filter((chip) => chip.selected)
          .map((chip) => chip.value)
      ).toEqual([CUSTOM_PICK]);
      expect(
        byTestId(fixture, 'custom-fragment')
          .injector.get(CodeEditorComponent)
          .code()
      ).toBe(example.shader.fragment);
      expect(stageOptions(waves)[0]?.shader).toEqual({
        fragment: example.shader.fragment,
      });
    });
  });

  it('offers "Edit in Custom" for an example only', async () => {
    const { fixture } = await render();
    const button = () => byTestId(fixture, 'edit-example');
    expect(button()).toBeNull();

    pickShader(fixture, EXAMPLE_SHADERS[0].name);
    await fixture.whenStable();
    expect(button()).not.toBeNull();

    pickShader(fixture, CUSTOM_PICK);
    await fixture.whenStable();
    expect(button()).toBeNull();
  });
});
