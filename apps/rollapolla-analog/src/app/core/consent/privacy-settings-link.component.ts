import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { reopenGatekeeper } from './gatekeeper';

/** Where the privacy policy explains how to change one's choices. */
const CHOICES_SECTION = '/privacy#choices';

/**
 * "Privacy settings": opens Ezoic's consent window again, so withdrawing a
 * consent is as easy as giving it (Art. 7(3) GDPR). Where the window
 * cannot open, it leads to the privacy policy's section on changing one's
 * choices, as its `href` does without JavaScript.
 */
@Component({
  selector: 'rap-privacy-settings-link',
  template: `
    <a
      [href]="choicesSection"
      data-testid="privacy-settings-link"
      (click)="open($event)"
      >Privacy settings</a
    >
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivacySettingsLinkComponent {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  protected readonly choicesSection = CHOICES_SECTION;

  protected open(event: MouseEvent): void {
    if (opensElsewhere(event)) return;
    event.preventDefault();
    if (!reopenGatekeeper(this.document.defaultView)) {
      void this.router.navigateByUrl(CHOICES_SECTION);
    }
  }
}

/** A click the browser turns into a new tab or window. */
function opensElsewhere(event: MouseEvent): boolean {
  return (
    event.button !== 0 ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey
  );
}
