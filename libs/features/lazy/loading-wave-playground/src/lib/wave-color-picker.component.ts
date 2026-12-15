import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  signal,
} from '@angular/core';
import { MatChipListboxChange, MatChipsModule } from '@angular/material/chips';
import { CUSTOM_COLOR, ColorChoice } from './color-choices';
import { keepPicked } from './keep-picked';

/**
 * A colour option of the wave as a row of swatch chips: the row's choices,
 * the last of them, Custom, taking its colour from a colour input beside
 * the chips. `color` is the CSS colour the picked chip sets.
 */
@Component({
  selector: 'feat-lazy-loading-wave-playground-color-picker',
  templateUrl: './wave-color-picker.component.html',
  styleUrls: ['./wave-color-picker.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatChipsModule],
})
export class WaveColorPickerComponent {
  /** the chips: the unset one first, Custom last */
  public readonly choices = input.required<readonly ColorChoice[]>();
  /** what the colour input starts with */
  public readonly customStart = input.required<string>();
  /** names the row for assistive technology */
  public readonly label = input.required<string>();
  /** the CSS colour picked; `undefined` leaves the option unset */
  public readonly color = model<string | undefined>();

  /** the colour input's value; `null` until it is first changed */
  private readonly customValue = signal<string | null>(null);

  /**
   * the chip of `color`: the first for no colour, the preset with that
   * value, else Custom, so a colour set from outside shows too
   */
  protected readonly picked = computed(() => {
    const color = this.color();
    if (color === undefined) {
      return this.choices()[0].id;
    }
    const preset = this.choices().find(
      (choice) => choice.id !== CUSTOM_COLOR && choice.value === color
    );
    return preset?.id ?? CUSTOM_COLOR;
  });
  /** the colour of Custom: the one picked, else the input's last or start */
  protected readonly custom = computed(
    () =>
      (this.picked() === CUSTOM_COLOR ? this.color() : undefined) ??
      this.customValue() ??
      this.customStart()
  );

  /** the swatch of a chip: its colour, the custom one, or the stage's text */
  protected swatch(choice: ColorChoice): string {
    return choice.id === CUSTOM_COLOR
      ? this.custom()
      : (choice.value ?? 'currentColor');
  }

  protected onPick(change: MatChipListboxChange): void {
    const id = keepPicked(change, this.picked());
    if (id != null) {
      this.pick(id);
    }
  }

  /** a colour from the input picks Custom */
  protected onCustomInput(hex: string): void {
    this.customValue.set(hex);
    this.color.set(hex);
  }

  private pick(id: string): void {
    const choice = this.choices().find((candidate) => candidate.id === id);
    this.color.set(id === CUSTOM_COLOR ? this.custom() : choice?.value);
  }
}
