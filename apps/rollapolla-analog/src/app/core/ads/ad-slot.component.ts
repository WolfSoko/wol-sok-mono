import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  OnInit,
  linkedSignal,
  ViewEncapsulation,
} from '@angular/core';
import { AD_PLACEMENTS, AdPlacement } from './ad-placements';
import { AD_SLOTS } from './ad-slots';

/** What Ezoic reports once it is done with a placeholder. */
interface SlotComplete {
  readonly placeholderId: number;
  readonly filled: boolean;
}

/**
 * One of RollaPolla's ad places: Ezoic's empty placeholder (nothing may sit
 * on it, Ezoic requires) in a wrapper that reserves the ad's space, so the
 * page does not shift when it fills. Hidden once Ezoic reports it left the
 * place empty; rendered nowhere without ads (development, e2e). Styled
 * without encapsulation, which would put an attribute on the placeholder.
 */
@Component({
  selector: 'rap-ad-slot',
  template: `
    @if (slots.enabled) {
      <aside
        class="rap-ad-slot"
        aria-label="Advertisement"
        data-testid="ad-slot"
        [hidden]="unfilled()"
      >
        <div [id]="placeholderElementId()"></div>
      </aside>
    }
  `,
  styles: `
    .rap-ad-slot {
      display: flex;
      justify-content: center;
      min-height: 250px;
      margin-block: 1.5rem;
    }
    .rap-ad-slot[hidden] {
      display: none;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdSlotComponent implements OnInit {
  protected readonly slots = inject(AD_SLOTS);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  public readonly placement = input.required<AdPlacement>();

  private readonly placeholderId = computed(
    () => AD_PLACEMENTS[this.placement()]
  );
  protected readonly placeholderElementId = computed(
    () => `ezoic-pub-ad-placeholder-${this.placeholderId()}`
  );
  /** Left empty by Ezoic in this page view; a new one asks again. */
  protected readonly unfilled = linkedSignal({
    source: this.slots.pageViews,
    computation: () => false,
  });

  public ngOnInit(): void {
    if (!this.slots.enabled) return;
    const placeholderId = this.placeholderId();
    this.slots.register(placeholderId);
    const onComplete = (event: Event): void => {
      const detail = (event as CustomEvent<SlotComplete>).detail;
      if (detail?.placeholderId === placeholderId) {
        this.unfilled.set(!detail.filled);
      }
    };
    this.document.addEventListener('ezSlotComplete', onComplete);
    this.destroyRef.onDestroy(() => {
      this.document.removeEventListener('ezSlotComplete', onComplete);
      this.slots.unregister(placeholderId);
    });
  }
}
