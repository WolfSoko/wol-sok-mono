import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  OutputEmitterRef,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { type Rgb } from '@wolsok/feat-bacteria-rendering';
import { injectGameAnalytics } from '../../analytics/game-analytics';
import { StageBusy } from '../../busy/stage-busy';
import { FeatureTogglesService } from '../../feature-toggles.service';
import { GameTextPipe, medalKey } from '../../i18n/game-texts';
import { I18nService } from '../../i18n/i18n.service';
import { TranslatePipe } from '../../i18n/translate.pipe';
import {
  ACHIEVEMENTS,
  ADMIN_PATH,
  BOT_DIFFICULTIES,
  CampaignSummary,
  galleryPath,
  galleryUrl,
  Level,
  LEVELS,
  MEDAL_TIERS_RAREST_FIRST,
  MISSIONS,
} from '@wolsok/feat-shared-bacteria-engine';
import { RankStandingComponent } from '../../rank/rank-standing.component';
import { GhostChallengeComponent } from '../../ghost/ghost-challenge.component';
import { DnaCounterComponent } from '../kit/dna-counter.component';
import { BacteriumMenuComponent } from './bacterium-menu.component';
import { DEFAULT_PLAYER_RGB } from './bacterium/bacterium-look';
import {
  type BacteriumItemId,
  bacteriumItems,
} from './bacterium/bacterium-items';
import { GameAccount } from '../../storage/game-account';
import { onGameSite } from '../../support/game-support';
import { GameSupport } from '../../support/game-support.service';
import { AccountChipComponent } from '../../guest/account-chip.component';
import { LabPassCardComponent } from '../../guest/lab-pass-card.component';
import { LabPass } from '../../guest/lab-pass.service';
import { InstallBannerComponent } from '../../support/install-banner.component';
import { StatsBannerComponent } from '../../analytics/stats-banner.component';
import { StatsConsent } from '../../analytics/stats-consent.service';
import { InstallOffer } from '../../support/install-offer.service';
import { SiteFooterComponent } from '../../support/site-footer.component';
import {
  SUPPORT_DIALOG_HEADING_ID,
  SupportDialogComponent,
} from '../../support/support-dialog.component';

/** The sub screens the main menu opens. */
export type MenuPage =
  | 'colony'
  | 'profile'
  | 'friends'
  | 'settings'
  | 'help'
  | 'evolution'
  | 'leaderboards'
  | 'my-matches';

/**
 * The landing screen of the game: the title, a bacterium whose parts are
 * the ways into play and to the other screens (a new game in its nucleus,
 * the training until its missions are done), the utilities as tiles below
 * it, and a card with the campaign so far, and the way straight on with it.
 *
 * A dumb component - it shows what it is given and reports what the player
 * picks. Only the way to support the game it finds itself, as it differs
 * between the web and the Play Store app; who plays, with a guest's way to
 * sign in and, from the third day, the notice that an unused guest account
 * is deleted; and, on the game's own site, the offer to install it, the
 * legal lines under everything and, for the owner, the way to the admin
 * area. The matches of the day are a page of the game's site everywhere.
 */
@Component({
  selector: 'feat-lazy-bac-game-main-menu',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
    RankStandingComponent,
    RouterLink,
    GhostChallengeComponent,
    DnaCounterComponent,
    BacteriumMenuComponent,
    InstallBannerComponent,
    StatsBannerComponent,
    AccountChipComponent,
    LabPassCardComponent,
    SiteFooterComponent,
    TranslatePipe,
    GameTextPipe,
  ],
  templateUrl: './main-menu.component.html',
  styleUrl: './main-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MainMenuComponent {
  public readonly campaign = input.required<CampaignSummary>();
  public readonly sound = input(true);
  /** The level of a run someone shared, to fight as a ghost - null without. */
  public readonly challenge = input<Level | null>(null);
  /**
   * True with the game's cloud: then the friends are a part of the
   * bacterium, and so are the leaderboards while the owner's toggle shows
   * them.
   */
  public readonly cloudAvailable = input(false);
  /** The friend requests waiting for an answer, counted on their part. */
  public readonly friendRequests = input(0);
  /**
   * The DNA left to spend while it buys something - the badge on the
   * Evolution part - 0 while it buys nothing.
   */
  public readonly evolveDna = input(0);
  /** The DNA left while it buys a skin - the badge on the My Colony part - 0 otherwise. */
  public readonly colonyDna = input(0);
  /** The DNA left to spend, shown in the card as on My Colony. */
  public readonly dna = input(0);
  /** The DNA all the XP so far has earned, spent or not. */
  public readonly dnaEarned = input(0);
  /** False while the storage has not told what DNA is held - so until it is bound. */
  public readonly dnaLoaded = input(false);
  /** True while the game fills the whole screen rather than its page. */
  public readonly fullscreen = input(false);
  /** The training missions done - the way to the training shows until all are. */
  public readonly missionsDone = input(0);
  /** True where online matches can be played: the bacterium's online part. */
  public readonly onlineAvailable = input(false);
  /** The player's colony colour, which lights the bacterium's rim. */
  public readonly playerColor = input<Rgb>(DEFAULT_PLAYER_RGB);
  /**
   * True while something opaque lies over the menu - a film: what moves
   * in it only to be looked at holds still meanwhile.
   */
  public readonly covered = input(false);

  /** A new game, to set up step by step. */
  public readonly newGame = output<void>();
  /** Straight into the furthest level the campaign has opened. */
  public readonly continueCampaign = output<void>();
  /** To the training's missions. */
  public readonly training = output<void>();
  /** Straight to the online lobby, from the bacterium's online part. */
  public readonly online = output<void>();
  public readonly open = output<MenuPage>();
  public readonly soundChange = output<boolean>();
  /** Onto the whole screen (true) or back into the page (false). */
  public readonly fullscreenChange = output<boolean>();
  public readonly fightChallenge = output<void>();
  public readonly dismissChallenge = output<void>();

  private readonly busy = inject(StageBusy);

  public constructor() {
    // A sign-in that brought no profile of its own goes on to make one.
    effect(() => {
      if (this.labPass.onboardingDue()) {
        untracked(() => {
          this.labPass.startOnboarding();
          this.open.emit('profile');
        });
      }
    });
  }

  /**
   * Emits a way into a new game behind the stage's spinner: the screen it
   * opens takes a moment to lay out. A match is started behind it by the
   * stage, which takes the screen on the tap first.
   */
  private busyEmit(output: OutputEmitterRef<void>): void {
    this.busy.run(() => output.emit());
  }

  protected readonly medalCount = computed(() =>
    Object.values(this.campaign().medals).reduce((sum, n) => sum + n, 0)
  );

  /** The card's DNA glows while either part's badge says it buys something. */
  protected readonly dnaReady = computed(
    () => this.evolveDna() > 0 || this.colonyDna() > 0
  );

  protected readonly medalKey = medalKey;
  protected readonly tiers = MEDAL_TIERS_RAREST_FIRST;
  protected readonly totalLevels = LEVELS.length;
  protected readonly totalMedals = LEVELS.length * BOT_DIFFICULTIES.length;
  protected readonly totalAchievements = ACHIEVEMENTS.length;
  protected readonly totalMissions = MISSIONS.length;

  private readonly toggles = inject(FeatureTogglesService).toggles;
  /** The leaderboards' part: with the cloud, while the owner shows them. */
  protected readonly showsBoards = computed(
    () => this.cloudAvailable() && this.toggles().leaderboards
  );
  /**
   * The main menu's items, the parts of its bacterium (#3194): the nucleus
   * a new game, online and the screens round the rim.
   */
  protected readonly bacteriumItems = computed(() =>
    bacteriumItems({
      training: this.missionsDone() < this.totalMissions,
      online: this.onlineAvailable(),
      friends: this.cloudAvailable(),
      leaderboards: this.showsBoards(),
      colonyDna: this.colonyDna(),
      evolveDna: this.evolveDna(),
      friendRequests: this.friendRequests(),
      gallery: { url: this.galleryUrl(), external: !this.onSite },
    })
  );

  protected readonly support = inject(GameSupport);
  protected readonly installOffer = inject(InstallOffer);
  /** The Lab Pass, which the install offer waits behind. */
  protected readonly labPass = inject(LabPass);
  protected readonly stats = inject(StatsConsent);
  /** True on the game's own site, where the support options are provided. */
  protected readonly onSite = onGameSite();
  private readonly account = inject(GameAccount);
  /**
   * True for the owner on the game's own site, the one with the admin
   * route - the shell has none.
   */
  protected readonly showsAdmin = computed(
    () => this.onSite && this.account.owner()
  );
  protected readonly adminPath = ADMIN_PATH;
  private readonly i18n = inject(I18nService);
  /**
   * The matches of the day (`publicSite`), in the game's language: a page
   * of the site the game runs on, or of the game's site in a tab of its
   * own from the shell.
   */
  protected readonly galleryUrl = computed(() =>
    this.onSite
      ? galleryPath(this.i18n.language())
      : galleryUrl(this.i18n.language())
  );
  private readonly dialog = inject(MatDialog);
  private readonly analytics = injectGameAnalytics();

  /** Where a part of the bacterium leads. */
  protected pickPart(id: BacteriumItemId): void {
    switch (id) {
      case 'gallery':
        // A link: the browser follows it.
        return;
      case 'play':
        this.busyEmit(this.newGame);
        return;
      case 'online':
        this.busyEmit(this.online);
        return;
      case 'training':
        this.busyEmit(this.training);
        return;
      default:
        this.open.emit(id);
    }
  }

  /** The Play tips, in the app, where the Buy Me a Coffee page is not allowed. */
  protected openTips(): void {
    this.analytics.track('tip_dialog_opened');
    this.dialog.open(SupportDialogComponent, {
      maxWidth: '30rem',
      ariaLabelledBy: SUPPORT_DIALOG_HEADING_ID,
    });
  }
}
