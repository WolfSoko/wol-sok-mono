import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  MatChipListbox,
  MatChipListboxChange,
  MatChipOption,
} from '@angular/material/chips';
import { By } from '@angular/platform-browser';
import {
  COLOR_CHOICES,
  CUSTOM_COLOR,
  CUSTOM_START_COLOR,
  UNSET_COLOR,
} from './color-choices';
import { WaveColorPickerComponent } from './wave-color-picker.component';

@Component({
  imports: [WaveColorPickerComponent],
  template: `<feat-lazy-loading-wave-playground-color-picker
    label="dot colour"
    [choices]="choices"
    [customStart]="customStart"
    [(color)]="color"
  />`,
})
class HostComponent {
  public readonly choices = COLOR_CHOICES;
  public readonly customStart = CUSTOM_START_COLOR;
  public readonly color = signal<string | undefined>(undefined);
}

describe('WaveColorPickerComponent', () => {
  async function render() {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const listbox = fixture.debugElement
      .query(By.directive(MatChipListbox))
      .injector.get(MatChipListbox);
    const chips = () =>
      fixture.debugElement
        .queryAll(By.directive(MatChipOption))
        .map((chip) => chip.injector.get(MatChipOption));
    const input = (): HTMLInputElement =>
      fixture.debugElement.query(By.css('input[type="color"]')).nativeElement;
    const pick = async (id: string | undefined) => {
      listbox.change.emit(new MatChipListboxChange(listbox, id));
      await fixture.whenStable();
    };
    const typeCustom = async (hex: string) => {
      input().value = hex;
      input().dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const picked = () =>
      chips()
        .filter((chip) => chip.selected)
        .map((chip) => chip.value);
    return { fixture, listbox, chips, input, pick, typeCustom, picked };
  }

  it('shows a chip with a swatch for every choice, the first picked', async () => {
    const { fixture, chips, picked } = await render();

    expect(chips().map((chip) => chip.value)).toEqual(
      COLOR_CHOICES.map((choice) => choice.id)
    );
    expect(picked()).toEqual([COLOR_CHOICES[0].id]);
    const swatches = fixture.debugElement
      .queryAll(By.css('.swatch'))
      .map((swatch) => (swatch.nativeElement as HTMLElement).style.background);
    expect(swatches).toHaveLength(COLOR_CHOICES.length);
    expect(swatches[0].toLowerCase()).toBe('currentcolor');
  });

  it('keeps the swatch on the picked chip instead of a check mark', async () => {
    const { listbox } = await render();

    expect(listbox.hideSingleSelectionIndicator).toBe(true);
  });

  it('names the row and its colour input', async () => {
    const { fixture, input } = await render();

    expect(
      fixture.debugElement
        .query(By.directive(MatChipListbox))
        .nativeElement.getAttribute('aria-label')
    ).toBe('dot colour');
    expect(input().getAttribute('aria-label')).toBe('custom dot colour');
    expect(input().value).toBe(CUSTOM_START_COLOR);
  });

  it('sets the colour of the picked chip', async () => {
    const { fixture, pick, picked } = await render();

    await pick('teal');

    expect(picked()).toEqual(['teal']);
    expect(fixture.componentInstance.color()).toBe(
      COLOR_CHOICES.find((choice) => choice.id === 'teal')?.value
    );
  });

  it('unsets the colour with the first chip', async () => {
    const { fixture, pick } = await render();
    await pick('primary');

    await pick(UNSET_COLOR);

    expect(fixture.componentInstance.color()).toBeUndefined();
  });

  it('takes the colour input’s colour for Custom', async () => {
    const { fixture, pick } = await render();

    await pick(CUSTOM_COLOR);

    expect(fixture.componentInstance.color()).toBe(CUSTOM_START_COLOR);
  });

  it('picks Custom with the colour typed into the input', async () => {
    const { fixture, typeCustom, picked } = await render();

    await typeCustom('#123456');

    expect(picked()).toEqual([CUSTOM_COLOR]);
    expect(fixture.componentInstance.color()).toBe('#123456');
  });

  it('shows a colour set from outside on its chip, an unknown one as Custom', async () => {
    const { fixture, picked, input } = await render();
    const teal = COLOR_CHOICES.find((choice) => choice.id === 'teal')?.value;

    fixture.componentInstance.color.set(teal);
    await fixture.whenStable();
    expect(picked()).toEqual(['teal']);

    fixture.componentInstance.color.set('#abcdef');
    await fixture.whenStable();
    expect(picked()).toEqual([CUSTOM_COLOR]);
    expect(input().value).toBe('#abcdef');

    fixture.componentInstance.color.set(undefined);
    await fixture.whenStable();
    expect(picked()).toEqual([UNSET_COLOR]);
  });

  it('keeps the picked chip when it is clicked again', async () => {
    const { fixture, listbox, pick, picked } = await render();
    await pick('violet');

    // clicking the picked chip again leaves the listbox without a value
    listbox.value = undefined;
    await pick(undefined);

    expect(listbox.value).toBe('violet');
    expect(picked()).toEqual(['violet']);
    expect(fixture.componentInstance.color()).toBe(
      COLOR_CHOICES.find((choice) => choice.id === 'violet')?.value
    );
  });
});
