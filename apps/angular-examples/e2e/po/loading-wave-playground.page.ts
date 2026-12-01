import { Locator, Page } from '@playwright/test';
import { AngularExamplesPage } from './angular-examples.page';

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
  /** the chip of the variant picked now */
  public readonly pickedVariant: Locator;
  /** "Cycle variants", which lets the variants take turns */
  public readonly cycleToggle: Locator;
  /** "Edit in Custom", shown while an example shader is picked */
  public readonly editExample: Locator;
  /** the options as JSON, to copy */
  public readonly options: Locator;
  /** the text of the custom shader's editor */
  public readonly customFragmentText: Locator;
  private readonly customFragment: Locator;
  private readonly applyFragment: Locator;

  public constructor(private readonly page: Page) {
    this.gpuRenderer = page.getByTestId('gpu-renderer');
    this.smallElements = page.getByTestId('small-elements');
    this.gpuStage = page.getByTestId('gpu-stage');
    this.variantPicker = page.getByTestId('variant');
    this.pickedVariant = this.variantPicker.getByRole('option', {
      selected: true,
    });
    this.cycleToggle = page.getByTestId('cycle').getByRole('switch');
    // the code editor (Ace), whose text arrives through its hidden text input
    this.customFragment = page
      .getByTestId('custom-fragment')
      .locator('.ace_editor');
    this.applyFragment = page.getByTestId('apply-fragment');
    this.editExample = page.getByTestId('edit-example');
    this.options = page.getByTestId('options');
    this.customFragmentText = this.customFragment.locator('.ace_content');
  }

  /** opens the playground and waits until the loading screen has gone */
  public async open(): Promise<void> {
    await this.page.goto('/loadingWavePlayground');
    await new AngularExamplesPage(this.page).waitForAppStart();
  }

  /** the chip of a variant, by its label */
  public variant(label: string): Locator {
    return this.variantPicker.getByRole('option', { name: label, exact: true });
  }

  /** the chip of a dot colour, by its label */
  public color(label: string): Locator {
    return this.page
      .getByTestId('color')
      .getByRole('option', { name: label, exact: true });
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
