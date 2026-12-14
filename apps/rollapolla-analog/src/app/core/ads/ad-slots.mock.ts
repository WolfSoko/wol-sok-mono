import { signal } from '@angular/core';
import { AdSlots } from './ad-slots';

/** Ad slots that show, recording which placeholders came and went. */
export class RecordingAdSlots implements AdSlots {
  public readonly registered: number[] = [];
  public readonly unregistered: number[] = [];
  public readonly pageViews = signal(0);

  public constructor(public readonly enabled = true) {}

  public register(placeholderId: number): void {
    this.registered.push(placeholderId);
  }

  public unregister(placeholderId: number): void {
    this.unregistered.push(placeholderId);
  }
}

/** Whether `earlier` comes before `later` in the document. */
export function precedes(earlier: Element, later: Element): boolean {
  return Boolean(
    earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING
  );
}
