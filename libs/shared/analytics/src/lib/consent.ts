import { Signal } from '@angular/core';

export type ConsentChoice = 'granted' | 'denied';

/**
 * The visitor's say over analytics, as the UI sees it. Provided only where
 * analytics runs (`provideFirebaseAnalytics`), so components inject it
 * optionally and show nothing without it.
 */
export abstract class ConsentPrompt {
  /**
   * Whether a choice is due: none was made yet, or the visitor asked to
   * change it. The app decides where and when it asks.
   */
  public abstract readonly asking: Signal<boolean>;
  /** The choice in force, null while the visitor has made none. */
  public abstract readonly choice: Signal<ConsentChoice | null>;
  /** Asks again, so the visitor can change the choice. */
  public abstract ask(): void;
  public abstract decide(choice: ConsentChoice): void;
}

/**
 * Where a consent comes from, as `FirebaseAnalytics` follows it: the
 * prompt the UI sees, plus `restore` to apply an earlier choice (or start
 * listening for one) after the first render.
 */
export interface ConsentSource {
  readonly asking: Signal<boolean>;
  readonly choice: Signal<ConsentChoice | null>;
  ask(): void;
  decide(choice: ConsentChoice): void;
  restore(): void;
}

/**
 * Builds a consent source that hands each choice it settles on, the
 * restored one too, to `apply`.
 */
export type ConsentFactory = (
  apply: (choice: ConsentChoice) => void
) => ConsentSource;
