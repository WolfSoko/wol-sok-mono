import { DOCUMENT } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { WsThanosDirective } from '@wolsok/thanos';
import { ElemResizedDirective } from '@wolsok/ui-kit';
import { trackScreenViews } from './analytics/screen-views';
import { reportUserProperties } from './analytics/user-properties';
import {
  ArenaViewComponent,
  type GpuSelfTestResult,
} from '@wolsok/feat-bacteria-rendering';
import { OnlinePlayService } from './net/online-play.service';
import { StageBusyComponent } from './busy/stage-busy.component';
import { ArenaChoice } from './arena-choice';
import { CampaignService } from './campaign.service';
import { EvolutionService } from './evolution.service';
import { FeatureTogglesService } from './feature-toggles.service';
import { FilmPlayerComponent } from './films/film-player.component';
import { FilmScreen } from './films/film-screen';
import { IntroFilm } from './films/intro-film';
import { MatchEnd } from './flow/match-end';
import { MatchSetup } from './flow/match-setup';
import { OnlineFlow } from './flow/online-flow';
import { PlayGamesHandover } from './play-games/play-games-handover';
import { PlayFlow } from './flow/play-flow';
import { GpuSelfTestService } from './gpu-choice/gpu-self-test.service';
import { SimulationOverrideService } from './gpu-choice/simulation-override.service';
import { GameHapticsService } from './haptics.service';
import { MatchCountdownComponent } from './countdown/match-countdown.component';
import { HudBarComponent } from './hud-bar.component';
import { HudState } from './hud/hud-state';
import { I18nService } from './i18n/i18n.service';
import { TranslatePipe } from './i18n/translate.pipe';
import { EvolutionComponent } from './menu/colony/evolution.component';
import { FriendsScreenComponent } from './menu/friends/friends-screen.component';
import { HelpComponent } from './menu/help/help.component';
import { MainMenuComponent } from './menu/main/main-menu.component';
import { MyColonyComponent } from './menu/colony/my-colony.component';
import { NewGameComponent } from './menu/new-game/new-game.component';
import { AchievementsComponent } from './menu/achievements/achievements.component';
import { ProfileComponent } from './menu/profile/profile.component';
import { ProfileGate } from './menu/profile/profile-gate';
import { PlayInProgress } from './play-in-progress';
import { ProfileCurtainComponent } from './menu/profile/profile-curtain.component';
import { SettingsComponent } from './menu/settings/settings.component';
import { SwarmComponent } from './menu/kit/swarm.component';
import { LeaderboardsComponent } from './boards/leaderboards.component';
import { ModerationNoticesComponent } from './moderation/moderation-notices.component';
import { ModerationService } from './moderation/moderation.service';
import { ProgressService } from './progress.service';
import { MyMatchesComponent } from './replays/my-matches.component';
import { ReplayScreenComponent } from './replays/replay-screen.component';
import { GameSettingsService } from './settings.service';
import { SocialNoticesComponent } from './social/social-notices.component';
import { SocialService } from './social/social.service';
import { STAGE_PROVIDERS } from './stage-providers';
import { levelMusic, type Soundtrack } from '@wolsok/feat-bacteria-sound';
import { GameSoundService } from './sound/game-sound.service';
import { placeSplash } from './splash';
import { ArenaStage } from './stage/arena-stage';
import { StageFrame } from './stage/stage-frame';
import { StageFullscreen } from './stage/stage-fullscreen';
import { StageInput } from './stage/stage-input';
import { TouchPadsComponent } from './stage/touch-pads.component';
import { GameStateService } from './state/game-state.service';
import { GameStateStore } from './state/game.states';
import { PlayerService } from './state/player.service';
import { WinnerComponent } from './winner-info/winner.component';

/**
 * The stage: the arena with its HUD, the touch pads, the menu screens and
 * the panels laid over it. It lays them out and wires its parts together -
 * the stage (`stage/`), the HUD's state (`hud/`) and the flows through the
 * game (`flow/`) - and keeps what joins several of them: the music, the
 * GPU self-test, Escape and the browser leaving fullscreen. The rendered
 * films play on top of all of it (`films/`).
 */
@Component({
  imports: [
    HudBarComponent,
    MatCardModule,
    WsThanosDirective,
    MatButtonModule,
    MatIconModule,
    SocialNoticesComponent,
    ModerationNoticesComponent,
    TouchPadsComponent,
    ElemResizedDirective,
    WinnerComponent,
    SwarmComponent,
    MyColonyComponent,
    SettingsComponent,
    HelpComponent,
    FriendsScreenComponent,
    LeaderboardsComponent,
    MyMatchesComponent,
    ReplayScreenComponent,
    MainMenuComponent,
    NewGameComponent,
    ProfileComponent,
    ProfileCurtainComponent,
    AchievementsComponent,
    EvolutionComponent,
    TranslatePipe,
    ArenaViewComponent,
    StageBusyComponent,
    MatchCountdownComponent,
    FilmPlayerComponent,
  ],
  templateUrl: './bacteria-game.component.html',
  // One of each per stage: they hold its view of the arena and its way
  // through the game.
  providers: STAGE_PROVIDERS,
  styleUrls: ['./bacteria-game.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The game speaks its own language, whatever the page says.
  host: { '[attr.lang]': 'language()' },
})
export class BacteriaGameComponent implements AfterViewInit, OnDestroy {
  private readonly document = inject(DOCUMENT);
  private readonly store = inject(GameStateStore);
  private readonly gameStateService = inject(GameStateService);
  private readonly playerService = inject(PlayerService);
  private readonly haptics = inject(GameHapticsService);
  private readonly gpuSelfTest = inject(GpuSelfTestService);
  private readonly simulationOverride = inject(SimulationOverrideService);
  private readonly featureToggles = inject(FeatureTogglesService);
  protected readonly language = inject(I18nService).language;
  protected readonly settings = inject(GameSettingsService);
  protected readonly sound = inject(GameSoundService);
  protected readonly progress = inject(ProgressService);
  protected readonly evolution = inject(EvolutionService);
  protected readonly campaign = inject(CampaignService);
  /** The arena the next match is drawn in, picked on the briefing. */
  protected readonly arenaChoice = inject(ArenaChoice);
  protected readonly social = inject(SocialService);
  /** The ban holding the player, and the owner's notices (ADR 0012). */
  protected readonly moderation = inject(ModerationService);
  /** False where the device cannot vibrate - the setting is left out then. */
  protected readonly vibrationSupported = this.haptics.supported;

  /** The stage's fullscreen, its arena, the arena's frames and the input. */
  protected readonly stageFullscreen = inject(StageFullscreen);
  protected readonly arenaStage = inject(ArenaStage);
  protected readonly stageFrame = inject(StageFrame);
  protected readonly stageInput = inject(StageInput);
  /** What the HUD and the panels show of the match and its setup. */
  protected readonly hud = inject(HudState);
  /** The screens, the modes and starting, pausing and clearing a match. */
  protected readonly flow = inject(PlayFlow);
  protected readonly setup = inject(MatchSetup);
  protected readonly onlineFlow = inject(OnlineFlow);
  private readonly playGamesHandover = inject(PlayGamesHandover);
  protected readonly matchEnd = inject(MatchEnd);
  /** The screen the rendered films play on, over everything else. */
  protected readonly films = inject(FilmScreen);
  private readonly introFilm = inject(IntroFilm);

  /**
   * The arena on its canvas. A new resolution gets a new canvas - see
   * `ArenaStage.arenaLayout` - which is when the painter is built again.
   */
  private readonly arenaView = viewChild(ArenaViewComponent);
  private readonly ambienceRef =
    viewChild<ElementRef<HTMLCanvasElement>>('ambienceElement');
  private readonly minimapRef =
    viewChild<ElementRef<HTMLCanvasElement>>('minimapElement');
  @ViewChild('stageElement', { static: true })
  private stageRef!: ElementRef<HTMLElement>;
  @ViewChild(WsThanosDirective, { static: true })
  private thanos!: WsThanosDirective;
  /**
   * The frame around the arena canvas, inside the vaporized container -
   * hidden from the end of the effect until the stage shows what comes
   * next, see `ArenaStage.hideUntilPainted`. Missing where the template is
   * not rendered, as in the specs.
   */
  private readonly arenaFrame =
    viewChild<ElementRef<HTMLElement>>('arenaFrame');

  /**
   * What plays underneath: the level's music while the match is on, the
   * menu's between matches, and nothing on the pause menu, at the end of a
   * match and while a film plays, which brings its own.
   */
  private readonly soundtrack = computed<Soundtrack | null>(() => {
    if (this.films.showing() !== null) {
      return null;
    }
    const { running, underway, matchOver, level } = this.hud;
    // The level's music starts with the countdown, on the tap.
    if (underway()) {
      return levelMusic(level().id);
    }
    const inMenu = !running() && !matchOver() && !this.flow.resetting();
    return inMenu ? 'menu' : null;
  });

  constructor() {
    // Before the reset and the flow's start: the seat must hear of a
    // connection before the flow does, which starts the online match on it.
    this.gameStateService.playOnline(inject(OnlinePlayService));
    this.stageFullscreen.bind(() => this.stageRef?.nativeElement);
    this.arenaStage.bind({
      arenaView: this.arenaView,
      ambienceCanvas: this.ambienceRef,
      minimapCanvas: this.minimapRef,
      // Read on every use: the specs stand in for the template's parts.
      arenaFrame: () => this.arenaFrame(),
      thanos: () => this.thanos,
      declaring: this.flow.declaring,
    });
    trackScreenViews(
      computed(() =>
        this.flow.clearingArena() ? null : (this.flow.panel() ?? 'match')
      )
    );
    reportUserProperties();
    this.gameStateService.reset();
    // A series lasts for a visit of the page: one left unfinished last time
    // does not carry over.
    this.gameStateService.endSeries();
    this.onlineFlow.start();
    this.playGamesHandover.start();
    this.checkGpu();

    // The site's loading screen stays until the menu shows as stored, so
    // the visitor sees it go straight to the finished menu (#3241) - or to
    // the film that opens the game on its own site, which hands over to the
    // logo page after it (`IntroFilm.opening`, which takes the screen away).
    const gate = inject(ProfileGate);
    effect(() => {
      if (gate.ready()) {
        untracked(() => void this.introFilm.opening());
      }
    });
    // A match that starts by itself (the host's online start) takes the
    // screen from a film - which the player then neither saw nor skipped -
    // and from the logo page after the intro.
    effect(() => {
      if (this.hud.running()) {
        untracked(() => {
          this.films.close();
          this.introFilm.giveWay();
        });
      }
    });

    // A reload of the page would end the match, so the game's site holds
    // back its update offer while one is on, paused too (#3340).
    inject(PlayInProgress).holdWhile(this.hud.running);

    // A resumed match picks its music up where the match clock stands, so
    // it stays in step with a map that moves to it.
    effect(() => {
      const music = this.soundtrack();
      untracked(() =>
        this.sound.setMusic(music, this.store.snapshot().timePassed / 1000)
      );
    });
  }

  ngAfterViewInit(): void {
    // The owner's toggles once the game is up: Remote Config stays off the
    // start, and the defaults hold until it answered.
    this.featureToggles.start();
    this.stageFullscreen.open();
  }

  ngOnDestroy(): void {
    // A logo page must not hold the keys over the page that follows.
    this.introFilm.giveWay();
    this.gameStateService.leaveOnline();
    this.gameStateService.endSeries();
    this.gameStateService.cleanup();
    // The GPU simulation lives in this canvas's context, which goes with it.
    // The arena view disposes the painter.
    this.playerService.useSimulations(null);
    this.sound.setMusic(null);
    // Leaving the page must give the screen back as well.
    this.stageFullscreen.release();
  }

  /** Turns the sound on or off - with a tick to show it is on. */
  protected setSound(on: boolean): void {
    this.settings.set('sound', on);
    if (on) {
      this.sound.tick();
    }
  }

  /** Turns the sound effects on or off - with a tick to show they are on. */
  protected setEffects(on: boolean): void {
    this.settings.set('effects', on);
    if (on) {
      this.sound.tick();
    }
  }

  /** Turns the vibration on or off - with a buzz to show it is on. */
  protected setVibration(on: boolean): void {
    this.settings.set('vibration', on);
    if (on) {
      this.haptics.tap();
    } else {
      this.haptics.stop();
    }
  }

  /**
   * Follows the browser's fullscreen. Once it takes the stage off - Escape,
   * the back gesture, a system dialog, the settings toggle - the game reacts
   * as it does to Escape, which the browser consumes before it reaches
   * {@link onKeyDown}: a film is skipped, a running match pauses, a screen
   * stays open, and only the main menu leaves for the page.
   */
  @HostListener('document:fullscreenchange')
  @HostListener('document:webkitfullscreenchange')
  protected onFullscreenChange(): void {
    // The browser's top layer hides all but the element on the screen: the
    // site's loading screen goes along, so the menu never shows before the
    // profile is known (#3330).
    placeSplash(this.document);
    if (!this.stageFullscreen.followBrowser()) {
      return;
    }
    // The Escape the browser took was the film's: it skips the film and
    // nothing else. The stage keeps its own layout over the viewport, so
    // the match the film came before starts there, and the next gesture
    // that asks (pause, F, the button) takes the browser's screen again.
    if (this.films.escape()) {
      return;
    }
    // So was it the logo page's, which follows the intro.
    if (this.introFilm.giveWay()) {
      return;
    }
    if (this.hud.playing()) {
      this.gameStateService.togglePause();
    } else if (this.hud.countingDown() && this.hud.canPause()) {
      // The match would start behind the page: it waits paused instead -
      // but for a ranked one, which plays through as it does running.
      this.gameStateService.pause();
    } else if (this.flow.panel() === 'menu') {
      this.stageFullscreen.leave();
    }
  }

  @HostListener('document:keydown', ['$event'])
  public onKeyDown(event: KeyboardEvent): void {
    if (this.stageInput.keyDown(event) === 'escape') {
      this.onEscape();
    }
  }

  @HostListener('document:keyup', ['$event'])
  public onKeyUp(event: KeyboardEvent): void {
    this.stageInput.keyUp(event);
  }

  /**
   * Escape, as in any game: pauses a match, backs out of a screen, and only
   * from the main menu leaves fullscreen for the page.
   */
  private onEscape(): void {
    const { playing, paused, matchOver, countingDown } = this.hud;
    if (matchOver() || countingDown() || this.flow.resetting()) {
      return;
    }
    if (playing()) {
      this.flow.togglePause();
    } else if (this.flow.screen() !== 'menu') {
      this.flow.back();
    } else if (paused()) {
      this.flow.togglePause();
    } else {
      this.stageFullscreen.leave();
    }
  }

  /**
   * The GPU self-test runs once this device plays the deterministic
   * simulation: always with the owner's toggle on, else once the device
   * override opts it in (`?sim=gpu-int`) - from the URL at once, from the
   * storage maybe later than the arena. Ranked play needs its verdict as
   * well: ranked matches play gpu-int. The verdict goes on the canvas,
   * beside the simulation - for the e2e tests and for debugging.
   */
  private checkGpu(): void {
    this.simulationOverride.start();
    effect(() => {
      const toggles = this.featureToggles.toggles();
      if (
        toggles.deterministicSimulation ||
        toggles.rankedDaily ||
        toggles.rankedEndless ||
        this.simulationOverride.override() === 'gpu-int'
      ) {
        untracked(() => this.gpuSelfTest.check());
      }
    });
    effect(() => {
      const dataset = this.arenaView()?.canvas()?.dataset;
      if (dataset != null) {
        dataset['gpuSelfTest'] = selfTestState(this.gpuSelfTest.result());
      }
    });
  }
}

/** The GPU self-test's verdict, as the canvas carries it. */
function selfTestState(result: GpuSelfTestResult | null): string {
  if (result == null) {
    return 'pending';
  }
  if (result.error != null) {
    return 'error';
  }
  return result.ok ? 'passed' : 'failed';
}
