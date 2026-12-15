import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { enqueueEzoic, SLOT_COMPLETE_EVENT, SlotComplete } from './ezoic';

/**
 * How long a place keeps its height without word from Ezoic. Ezoic sends no
 * slot event where it never tries the place (site not approved yet, script
 * blocked), and an empty band must not stay for good.
 */
export const EMPTY_SLOT_TIMEOUT_MS = 10_000;

/**
 * One Ezoic ad place: Ezoic's empty placeholder div, inside a host that
 * reserves the ad's height against layout shift and gives it up once Ezoic
 * leaves the place empty, or says nothing in time while the place has no
 * ad; a later fill restores it. The host stays laid out, since Ezoic fills
 * only a visible place (a visitor may take longer than the timeout to
 * answer the consent dialog).
 *
 * In the browser it asks Ezoic for its placeholder after rendering and
 * destroys it once its view is gone, so a client-side navigation shows the
 * next page's place. One place per page, so this is Ezoic's one `showAds`
 * per page. Nothing runs while prerendering.
 */
@Component({
  selector: 'wolsok-ad-placeholder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div [id]="elementId()"></div>`,
  styles: `
    :host {
      display: block;
      min-height: 250px;
    }

    /* Collapsed, not display: none, so Ezoic can still lay out and fill it. */
    :host(.empty) {
      min-height: 0;
    }
  `,
  host: { '[class.empty]': 'empty()' },
})
export class AdPlaceholderComponent {
  /** The placeholder id from the Ezoic dashboard (`PLACEHOLDER_IDS`). */
  public readonly placeholderId = input.required<number>();

  protected readonly elementId = computed(
    () => `ezoic-pub-ad-placeholder-${this.placeholderId()}`
  );
  protected readonly empty = signal(false);

  private readonly document = inject(DOCUMENT);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  public constructor() {
    afterNextRender(() => {
      if (this.browser) {
        this.show();
      }
    });
  }

  private show(): void {
    const view = this.document.defaultView;
    if (!view) {
      return;
    }
    const id = this.placeholderId();
    const timeout = view.setTimeout(
      () => this.empty.set(!this.holdsAd()),
      EMPTY_SLOT_TIMEOUT_MS
    );
    const onComplete = (event: Event): void => {
      const detail = (event as CustomEvent<SlotComplete>).detail;
      if (detail?.placeholderId === id) {
        view.clearTimeout(timeout);
        this.empty.set(detail.filled !== true);
      }
    };
    // Listen before asking, as Ezoic's docs do.
    this.document.addEventListener(SLOT_COMPLETE_EVENT, onComplete);
    enqueueEzoic(view, (ezoic) => ezoic.showAds?.(id));
    this.destroyRef.onDestroy(() => {
      view.clearTimeout(timeout);
      this.document.removeEventListener(SLOT_COMPLETE_EVENT, onComplete);
      enqueueEzoic(view, (ezoic) => ezoic.destroyPlaceholders?.(id));
    });
  }

  /** Whether Ezoic put anything into the placeholder div. */
  private holdsAd(): boolean {
    return (
      (this.host.querySelector(`#${this.elementId()}`)?.childElementCount ??
        0) > 0
    );
  }
}
