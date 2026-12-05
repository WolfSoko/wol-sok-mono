import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { GUEST_IDLE_DAYS } from '../../guest/guest-visits';
import { SignIn } from '../../guest/sign-in.service';
import type { TranslationKey } from '../../i18n/game-texts';
import { TranslatePipe } from '../../i18n/translate.pipe';
import {
  GameAccount,
  type DeleteOutcome,
  type PlayerProfile,
} from '../../storage/game-account';

/** What the page says once a deletion ended, by how it ended. */
const OUTCOME_TEXTS: Readonly<Record<DeleteOutcome, TranslationKey>> = {
  deleted: 'settings.account.outcome.deleted',
  cancelled: 'settings.account.outcome.cancelled',
  'wrong-account': 'settings.account.outcome.wrongAccount',
  'sign-in-again': 'settings.account.outcome.signInAgain',
  failed: 'settings.account.outcome.failed',
};

/**
 * Settings -> Account (#3386): the Danger zone, where the player deletes
 * their account for good - asked once more on the page before anything
 * happens. A Google player confirms in Google's popup; the functions then
 * erase the account's data. Offered only where the game has a cloud.
 */
@Component({
  selector: 'feat-lazy-bac-game-account-settings',
  imports: [MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <section class="danger-zone" aria-labelledby="danger-zone-title">
      <h3 id="danger-zone-title">{{ 'settings.account.dangerZone' | t }}</h3>
      <p class="section-note">{{ 'settings.account.deleteNote' | t }}</p>
      @if (account.profile()?.guest) {
        <p class="hint">
          {{ 'settings.account.guestNote' | t: { days: idleDays } }}
        </p>
      }
      @if (confirming()) {
        <p class="confirm-question">
          {{ 'settings.account.confirm' | t }}
        </p>
        <div class="actions">
          <button
            mat-flat-button
            type="button"
            class="delete-for-good"
            [disabled]="signIn.busy()"
            (click)="deleteForGood()"
          >
            <mat-icon>delete_forever</mat-icon>
            {{ 'settings.account.deleteForGood' | t }}
          </button>
          <button mat-button type="button" (click)="confirming.set(false)">
            {{ 'common.cancel' | t }}
          </button>
        </div>
      } @else {
        <button
          mat-stroked-button
          type="button"
          class="delete"
          [disabled]="signIn.busy() || account.profile() === null"
          (click)="ask()"
        >
          <mat-icon>delete</mat-icon>
          {{ 'settings.account.delete' | t }}
        </button>
      }
      <!-- Always there, so screen readers announce the text it gets. -->
      <p class="outcome" role="status">
        @let outcome = outcomeText();
        @if (outcome !== null) {
          {{ outcome | t }}
        }
      </p>
    </section>
  `,
  styleUrls: ['./settings-page.scss', './account-settings.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountSettingsComponent {
  protected readonly account = inject(GameAccount);
  protected readonly signIn = inject(SignIn);
  protected readonly idleDays = GUEST_IDLE_DAYS;
  /** True while the page asks once more before deleting. */
  protected readonly confirming = signal(false);
  /**
   * The player the open question asks about, as their profile: every
   * change of who plays sets a new one, so a stale confirmation is told
   * at once, before the page renders again.
   */
  private confirmedFor: PlayerProfile | null = null;
  /** How the deletion asked for on this page ended, null before one. */
  private readonly outcome = signal<DeleteOutcome | null>(null);
  protected readonly outcomeText = computed(() => {
    const outcome = this.outcome();
    return outcome === null ? null : OUTCOME_TEXTS[outcome];
  });
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;

  public constructor() {
    // A confirmation holds for the player it was given for: any change of
    // who plays - a sign-in, a sign-out, another tab's - drops it, so the
    // second click never deletes an account nobody confirmed.
    effect(() => {
      this.account.profile();
      untracked(() => this.confirming.set(false));
    });
    // The button asked on is gone with the question: the focus goes on to
    // the answer that deletes.
    afterRenderEffect(() => {
      if (this.confirming()) {
        this.host.querySelector<HTMLElement>('.delete-for-good')?.focus();
      }
    });
  }

  protected ask(): void {
    this.confirmedFor = this.account.profile();
    this.confirming.set(true);
  }

  protected async deleteForGood(): Promise<void> {
    this.confirming.set(false);
    if (this.account.profile() !== this.confirmedFor) {
      this.outcome.set('cancelled');
      return;
    }
    this.outcome.set(null);
    const outcome = await this.signIn.deleteAccount();
    if (outcome !== null) {
      this.outcome.set(outcome);
    }
  }
}
