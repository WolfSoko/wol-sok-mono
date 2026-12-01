import { Locator, Page } from '@playwright/test';

/** the loading wave playground: its variant picker and what draws each stage */
export class LoadingWavePlaygroundPage {
  /** "drawn by: …" under the shader stage */
  public readonly gpuRenderer: Locator;
  /** the card of buttons and a chip, each with its own wave */
  public readonly smallElements: Locator;
  /** the shader stage, the first of the two large stages */
  public readonly gpuStage: Locator;
  /** the chips of the variants at the top of the page */
  public readonly variantPicker: Locator;
  /** "Cycle variants", which lets the built-in shaders take turns */
  public readonly cycleToggle: Locator;
  private readonly customFragment: Locator;
  private readonly applyFragment: Locator;

  public constructor(private readonly page: Page) {
    this.gpuRenderer = page.getByTestId('gpu-renderer');
    this.smallElements = page.getByTestId('small-elements');
    this.gpuStage = page.getByTestId('gpu-stage');
    this.variantPicker = page.getByTestId('variant');
    this.cycleToggle = page.getByTestId('cycle').getByRole('switch');
    // the code editor (Ace), whose text arrives through its hidden text input
    this.customFragment = page
      .getByTestId('custom-fragment')
      .locator('.ace_editor');
    this.applyFragment = page.getByTestId('apply-fragment');
  }

  public async open(): Promise<void> {
    await this.page.goto('/loadingWavePlayground');
  }

  /** the chip of a variant, by its label */
  public variant(label: string): Locator {
    return this.variantPicker.getByRole('option', { name: label, exact: true });
  }

  /** picks a shader for the WebGL stage by its label in the picker */
  public async pickShader(label: string): Promise<void> {
    await this.variant(label).click();
  }

  /** picks "Custom" and draws the stage with the given fragment */
  public async applyCustomFragment(fragment: string): Promise<void> {
    await this.pickShader('Custom');
    await this.customFragment.click();
    await this.page.keyboard.press('ControlOrMeta+A');
    await this.page.keyboard.insertText(fragment);
    await this.applyFragment.click();
  }
}
