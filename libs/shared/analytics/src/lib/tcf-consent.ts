import { signal } from '@angular/core';
import { ConsentChoice, ConsentFactory, ConsentSource } from './consent';

/** The part of the IAB TCF v2.2 `TCData` a consent is read from. */
export interface TcData {
  readonly gdprApplies?: boolean;
  readonly eventStatus?: string;
  readonly purpose?: { readonly consents?: Readonly<Record<number, boolean>> };
  readonly vendor?: { readonly consents?: Readonly<Record<number, boolean>> };
}

/** What a purpose needs from the visitor's choice in the CMP. */
export interface TcfRequirement {
  /** The vendor's id in the IAB Global Vendor List (Google: 755). */
  readonly vendor: number;
  /** The TCF purposes the vendor needs consent for. */
  readonly purposes: readonly number[];
}

type TcfListener = (tcData: TcData | null, success: boolean) => void;
type TcfApi = (
  command: 'addEventListener',
  version: 2,
  listener: TcfListener
) => void;

/**
 * The CMP's choice is final once it loaded an earlier one (`tcloaded`) or
 * the visitor acted in its window (`useractioncomplete`); `cmpuishown`
 * means the window is still open.
 */
const FINAL_EVENTS: ReadonlySet<string> = new Set([
  'tcloaded',
  'useractioncomplete',
]);

/**
 * A consent the site's consent management platform asks for, read through
 * the IAB TCF API (`window.__tcfapi`): granted only where the GDPR applies
 * and the visitor agreed to the vendor and to each purpose. Where the GDPR
 * does not apply, the CMP asks no one, so it counts as denied; where no CMP
 * answers (a blocked script), nothing is decided.
 */
export function tcfConsent(requirement: TcfRequirement): ConsentFactory {
  return (apply) => new TcfConsent(requirement, apply);
}

class TcfConsent implements ConsentSource {
  private readonly choiceState = signal<ConsentChoice | null>(null);

  /** The CMP asks, never the app. */
  public readonly asking = signal(false).asReadonly();
  public readonly choice = this.choiceState.asReadonly();

  public constructor(
    private readonly requirement: TcfRequirement,
    private readonly apply: (choice: ConsentChoice) => void
  ) {}

  public restore(): void {
    const tcfApi = (globalThis as { __tcfapi?: TcfApi }).__tcfapi;
    if (typeof tcfApi !== 'function') return;
    tcfApi('addEventListener', 2, (tcData, success) =>
      this.read(tcData, success)
    );
  }

  /** The visitor changes the choice in the CMP's own window. */
  public ask(): void {
    // nothing to do: the CMP asks
  }

  /** Only the CMP decides. */
  public decide(): void {
    // nothing to do: the CMP decides
  }

  private read(tcData: TcData | null, success: boolean): void {
    if (!success || !tcData?.eventStatus) return;
    if (!FINAL_EVENTS.has(tcData.eventStatus)) return;
    const choice = this.consented(tcData) ? 'granted' : 'denied';
    // a repeated grant goes on: it retries a start of the SDK that failed
    if (choice === 'denied' && this.choice() === 'denied') return;
    this.choiceState.set(choice);
    this.apply(choice);
  }

  private consented(tcData: TcData): boolean {
    if (tcData.gdprApplies !== true) return false;
    const purposes = tcData.purpose?.consents ?? {};
    return (
      tcData.vendor?.consents?.[this.requirement.vendor] === true &&
      this.requirement.purposes.every((purpose) => purposes[purpose] === true)
    );
  }
}
