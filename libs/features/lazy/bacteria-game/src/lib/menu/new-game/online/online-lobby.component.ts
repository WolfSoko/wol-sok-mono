import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import {
  GameTextPipe,
  playerNameText,
  renderGameText,
  type TranslationKey,
} from '../../../i18n/game-texts';
import { I18nService } from '../../../i18n/i18n.service';
import { TranslatePipe } from '../../../i18n/translate.pipe';
import { MatchmakerService } from '../../../net/matchmaker.service';
import { ModerationService } from '../../../moderation/moderation.service';
import { GameSettingsService } from '../../../settings.service';
import {
  getLevel,
  levelTitleText,
  MATCH_LEVELS,
} from '@wolsok/feat-shared-bacteria-engine';
import type { OnlineLobby } from '../../../net/online-match.service';
import { AvatarComponent } from '../../../social/avatar.component';
import { FriendsComponent } from '../../../social/friends.component';
import { SocialService } from '../../../social/social.service';
import { CODE_LENGTH } from '../../../storage/game-rooms';
import { OnlineRoomComponent } from './online-room.component';

/**
 * The lobby of online matches: find an opponent automatically, challenge a
 * friend who is online, or open a room and pass its code on - or join one
 * with its code. Once connected, it shows the room the two players
 * share. The code part reports what the player picks; finding an
 * opponent and challenging a friend it runs itself.
 */
@Component({
  selector: 'feat-lazy-bac-game-online-lobby',
  imports: [
    AvatarComponent,
    FriendsComponent,
    GameTextPipe,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    OnlineRoomComponent,
    TranslatePipe,
  ],
  templateUrl: './online-lobby.component.html',
  styleUrl: './online-lobby.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OnlineLobbyComponent {
  protected readonly matchmaker = inject(MatchmakerService);
  protected readonly social = inject(SocialService);
  protected readonly settings = inject(GameSettingsService);
  /** A ban takes online play away (ADR 0012): the lobby says so. */
  protected readonly moderation = inject(ModerationService);
  private readonly i18n = inject(I18nService);

  public readonly lobby = input.required<OnlineLobby>();
  /** False without the cloud or a browser that connects devices directly. */
  public readonly available = input(true);
  /**
   * The names of the host's and the guest's colony - colour names, which
   * are translated, "Left" and "Right" until the game names them.
   */
  public readonly colonyNames = input<readonly [string, string] | null>(null);

  public readonly host = output<void>();
  public readonly join = output<string>();
  public readonly leave = output<void>();

  protected readonly codeLength = CODE_LENGTH;
  /** The levels the matchmaking may ask for, under the level map's names. */
  protected readonly matchLevels = MATCH_LEVELS.map((level) => ({
    id: level.id,
    title: levelTitleText(level),
  }));
  /** The select's value for any level - Material reads null as none chosen. */
  protected readonly anyLevel = 'any';

  /** The level of the match the matchmaking found, and whose choice it was. */
  protected readonly pickedLevel = computed(() => {
    const picked = this.matchmaker.matchLevel();
    const lobby = this.lobby();
    if (picked === null || !lobby.auto || lobby.phase === 'idle') {
      return null;
    }
    return {
      title: levelTitleText(getLevel(picked.levelId)),
      key: `online.levelPicked.${picked.reason}` satisfies TranslationKey,
    };
  });

  public constructor() {
    // The matchmaking asks for the level set - also one restored late.
    effect(() => {
      const level = this.settings.value('matchLevel');
      untracked(() => this.matchmaker.setLevel(level));
    });
  }
  /** The code typed in so far. */
  protected readonly typed = signal('');

  /** The colony the player at this device steers, once connected. */
  protected readonly ownColony = computed(() => {
    const { role } = this.lobby();
    if (role === null) {
      return null;
    }
    const seat = role === 'host' ? 0 : 1;
    const name = this.colonyNames()?.[seat];
    if (name === undefined) {
      return this.i18n.t(seat === 0 ? 'online.left' : 'online.right');
    }
    const text = playerNameText(name);
    return text === null
      ? name
      : renderGameText(text, (key, params) => this.i18n.t(key, params));
  });

  /** Leaves the room, the match or the search - and takes a challenge back. */
  protected cancel(): void {
    this.social.cancelChallenge();
    if (this.matchmaker.state() !== 'idle') {
      void this.matchmaker.cancel();
    }
    this.leave.emit();
  }

  protected pickLevel(value: string): void {
    this.settings.set('matchLevel', value === this.anyLevel ? null : value);
  }

  protected type(event: Event): void {
    this.typed.set((event.target as HTMLInputElement).value);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.join.emit(this.typed());
  }
}
