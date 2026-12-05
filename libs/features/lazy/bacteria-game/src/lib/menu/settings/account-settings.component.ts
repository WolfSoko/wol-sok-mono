import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { GAME_SITE_URL } from '@wolsok/feat-shared-bacteria-engine';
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
  // A Google player confirms in the popup and never gets here; a guest
  // can link Google in the profile, which a Play Games player cannot.
  'sign-in-again': 'settings.account.outcome.signInAgainByEmail',
  failed: 'settings.account.outcome.failed',
};

/** What the page says once a deletion of `player`'s account ended. */
function outcomeText(
  outcome: DeleteOutcome,
  player: PlayerProfile | null
): TranslationKey {
  return outcome === 'sign-in-again' && player?.guest === true
    ? 'settings.account.outcome.signInAgain'
    : OUTCOME_TEXTS[outcome];
}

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
        @if (outcome === byEmail) {
          <a [href]="deletionPage">{{
            'settings.account.outcome.deletionPage' | t
          }}</a>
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
  /** The deletion page, on the game's own site even inside a shell. */
  protected readonly deletionPage = `${GAME_SITE_URL}/delete-account`;
  /** The message that sends the player to the deletion page's email way. */
  protected readonly byEmail: TranslationKey =
    'settings.account.outcome.signInAgainByEmail';
  /** True while the page asks once more before deleting. */
  protected readonly confirming = signal(false);
  /**
   * The player the open question asks about, as their profile: every
   * change of who plays sets a new one, so a stale confirmation is told
   * at once, before the page renders again.
   */
  private confirmedFor: PlayerProfile | null = null;
  /** What the page says on the deletion asked for on it, null before one. */
  protected readonly outcomeText = signal<TranslationKey | null>(null);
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
    const player = this.confirmedFor;
    if (this.account.profile() !== player) {
      this.outcomeText.set(outcomeText('cancelled', player));
      return;
    }
    this.outcomeText.set(null);
    const outcome = await this.signIn.deleteAccount();
    if (outcome !== null) {
      this.outcomeText.set(outcomeText(outcome, player));
    }
  }
}
