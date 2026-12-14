import { MatChipListboxChange } from '@angular/material/chips';

/**
 * The chip a single-select listbox picked. Clicking the picked chip again
 * unselects it, and the listbox then names no value: one chip stays picked,
 * so the listbox is set back to `current` and `undefined` comes back.
 */
export function keepPicked<T>(
  change: MatChipListboxChange,
  current: T
): T | undefined {
  const picked: T | undefined = change.value;
  if (picked == null) {
    change.source.value = current;
    return undefined;
  }
  return picked;
}
