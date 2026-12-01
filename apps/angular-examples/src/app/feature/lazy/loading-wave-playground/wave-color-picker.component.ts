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
  selector: 'app-wave-color-picker',
  templateUrl: './wave-color-picker.component.html',
  styleUrls: ['./wave-color-picker.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatChipsModule],
})
export class WaveColorPickerComponent {
  /** the chips, the first one picked at the start */
  public readonly choices = input.required<readonly ColorChoice[]>();
  /** what the colour input starts with */
  public readonly customStart = input.required<string>();
  /** names the row for assistive technology */
  public readonly label = input.required<string>();
  /** the CSS colour picked; `undefined` leaves the option unset */
  public readonly color = model<string | undefined>();

  /** the id of the picked chip; `null` until the first pick: the first chip */
  private readonly pickedId = signal<string | null>(null);
  /** the colour input's value; `null` until it is first changed */
  private readonly customValue = signal<string | null>(null);

  protected readonly picked = computed(
    () => this.pickedId() ?? this.choices()[0].id
  );
  protected readonly custom = computed(
    () => this.customValue() ?? this.customStart()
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
    this.pick(CUSTOM_COLOR);
  }

  private pick(id: string): void {
    this.pickedId.set(id);
    const choice = this.choices().find((candidate) => candidate.id === id);
    this.color.set(id === CUSTOM_COLOR ? this.custom() : choice?.value);
  }
}
