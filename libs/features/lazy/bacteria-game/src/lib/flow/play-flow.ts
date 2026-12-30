import {
  afterNextRender,
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { concat, defer, Observable, Subject } from 'rxjs';
import { finalize, map, tap } from 'rxjs/operators';
import { armedTap } from '../armed-tap';
import { StageBusy } from '../busy/stage-busy';
import { CampaignService } from '../campaign.service';
import { BossFilm } from '../films/boss-film';
import { FilmScreen } from '../films/film-screen';
import { TutorialFilm } from '../films/tutorial-film';
import { GameHapticsService } from '../haptics.service';
import { HudState } from '../hud/hud-state';
import { LabPass } from '../guest/lab-pass.service';
import { I18nService } from '../i18n/i18n.service';
import type { DailyCard } from './daily-card';
import type { PlayKind } from '../play-kinds';
import { type NewGameEntry, opponentOf } from './play-modes';
import { ProgressService } from '../progress.service';
import { RankedService } from '../ranked/ranked.service';
import { GameSettingsService } from '../settings.service';
import { GameSoundService } from '../sound/game-sound.service';
import { levelMusic } from '@wolsok/feat-bacteria-sound';
import { ArenaStage } from '../stage/arena-stage';
import { effectOver } from '../stage/effect-over';
import { StageFrame } from '../stage/stage-frame';
import { StageFullscreen } from '../stage/stage-fullscreen';
import {
  isRunOver,
  MissionId,
  ONLINE_LOCKS,
} from '@wolsok/feat-shared-bacteria-engine';
import { GameStateService } from '../state/game-state.service';
import { GameStateStore } from '../state/game.states';
import { playKindOf } from './play-kind';
import { backLabelKey, opensFrom, parentScreen } from './stage-screens';
import type { MenuScreen, SettingsPage, StagePanel } from './stage-screens';

/**
 * What plays before a match, on the tap that starts it: resolves once the
 * match may start, null where nothing is due and it starts at once.
 */
type Prelude = () => Promise<unknown> | null;

/**
 * The way through the game on one stage: which menu screen or panel is
 * open, the modes a new game sets up and starts - the campaign, the
 * training, the daily level, an endless run, free play - with their ranked
 * declarations, and starting, pausing and clearing a match. Provided by the
 * stage component, one per stage.
 */
@Injectable()
export class PlayFlow {
  private readonly store = inject(GameStateStore);
  private readonly gameStateService = inject(GameStateService);
  private readonly busy = inject(StageBusy);
  private readonly settings = inject(GameSettingsService);
  private readonly sound = inject(GameSoundService);
  private readonly haptics = inject(GameHapticsService);
  private readonly i18n = inject(I18nService);
  private readonly progress = inject(ProgressService);
  private readonly campaign = inject(CampaignService);
  private readonly ranked = inject(RankedService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly hud = inject(HudState);
  private readonly stageFullscreen = inject(StageFullscreen);
  private readonly arenaStage = inject(ArenaStage);
  private readonly stageFrame = inject(StageFrame);
  private readonly labPass = inject(LabPass);
  private readonly films = inject(FilmScreen);
  private readonly tutorialFilm = inject(TutorialFilm);
  private readonly bossFilm = inject(BossFilm);
  private readonly cleared = new Subject<void>();
  /**
   * Counts the matches started and the resets begun: a start that waited -
   * for a declaration, for the arena - sees by it whether the stage moved
   * on meanwhile, even when that match is over again by then.
   */
  private stageMoves = 0;

  /**
   * Which of the menu screens is open while no match runs - and, while one
   * is paused, whether the settings are open on top of the pause menu.
   */
  public readonly screen = signal<MenuScreen>('menu');
  /**
   * The page of the settings open, null for their overview - which every
   * opening of the settings starts on.
   */
  public readonly settingsPage = signal<SettingsPage | null>(null);
  /**
   * True while the arena is being cleared after a match: the state passes
   * through "paused" then, which is not a pause the player asked for.
   */
  public readonly resetting = signal(false);
  /**
   * True while the ended match's arena turns to dust, and while the film
   * that match earned plays after it, before its result shows (see
   * {@link dissolveArena}).
   */
  public readonly dissolving = signal(false);
  /**
   * True while the arena turns to dust - the ended match's before its
   * result, with the film it earned, or the last one's on a reset: no
   * panel shows meanwhile.
   */
  public readonly clearingArena = computed(
    () => this.resetting() || this.dissolving()
  );
  /**
   * Fires each time the arena is clear again after a reset, whatever the
   * reset came to - for what waited for it, as an online start does.
   */
  public readonly arenaCleared$ = this.cleared.asObservable();
  /**
   * The panel laid over the arena: the match result, the pause menu, one of
   * the menu screens - or none, while a match is on.
   */
  public readonly panel = computed<StagePanel>(() => {
    if (this.clearingArena()) {
      return null;
    }
    if (this.hud.matchOver()) {
      return 'over';
    }
    if (this.hud.paused()) {
      return this.screen() === 'settings' ? 'settings' : 'pause';
    }
    return this.hud.running() ? null : this.screen();
  });
  /**
   * True while a menu screen fills the stage: what lies under it - the
   * arena, its bar and the seats - is out of reach then.
   */
  public readonly screenOpen = computed(() => {
    const panel = this.panel();
    return panel !== null && panel !== 'pause' && panel !== 'over';
  });
  /**
   * Names where `back()` leads from the open screen - the pause menu, the
   * profile or the menu - for its back button.
   */
  public readonly backLabel = computed(() =>
    this.i18n.t(
      this.onSettingsPage()
        ? 'settings.title'
        : backLabelKey(this.screen(), this.hud.paused())
    )
  );

  public constructor() {
    // A sign-in's onboarding belongs to the screen it was made on: once the
    // player moves on, it never opens the profile unasked. The profile's
    // welcome stays on the screens opened from it, and ends once the player
    // leaves the profile.
    effect(() => {
      const panel = this.panel();
      untracked(() => {
        this.labPass.moveOn();
        if (!opensFrom(panel, 'profile')) {
          this.labPass.endOnboarding();
        }
        // Once the settings leave the stage - a paused match resumed by its
        // key, say, which keeps the screen - they open on their overview
        // again.
        if (panel !== 'settings') {
          this.settingsPage.set(null);
        }
      });
    });
  }

  /** True while a ranked attempt is being declared. */
  public readonly declaring = signal(false);
  /** Ranked play as the new game offers it, by mode. */
  public readonly rankedOffers = computed(() => ({
    daily: this.ranked.offer('daily', this.settings.value('ranked')),
    endless: this.ranked.offer('endless', this.settings.value('ranked')),
  }));

  /** Where a new game opens - on the mode last played, to pick another. */
  public readonly newGameEntry = signal<NewGameEntry>({
    kind: null,
    step: 'mode',
  });
  /** The levels of the ladder open so far, for the campaign's mode card. */
  public readonly openLevels = computed(
    () => this.campaign.summary().openLevels
  );
  /** The mode picked in a new game this visit, null before. */
  private readonly lastKind = signal<PlayKind | null>(null);
  /** The mode last played, see `playKindOf`. */
  public readonly playKind = computed((): PlayKind => {
    return playKindOf({
      matchKind: this.store.matchRules().kind,
      lastKind: this.lastKind(),
      mode: this.store.mode(),
      freePlay: this.settings.value('freePlay'),
    });
  });
  /**
   * The locked levels of the level choice: the ladder's, and online the
   * big maps, which the CPU both devices run cannot keep up with.
   */
  public readonly choiceLocks = computed(() =>
    this.lastKind() === 'online' ? ONLINE_LOCKS : this.campaign.locks()
  );

  /** Today's daily level for the main menu. */
  public readonly dailyCard = computed((): DailyCard => {
    const { levelId, attemptsLeft, streak } = this.progress.daily();
    return { levelId, attemptsLeft, streak };
  });
  /**
   * The mission the player picked - kept whatever the progress tells
   * meanwhile - null to offer the first one still to do.
   */
  private readonly pickedMission = signal<MissionId | null>(null);
  /**
   * The training mission picked in a new game - the first one still to do
   * until the player picks another.
   */
  public readonly missionId = computed(
    () => this.pickedMission() ?? this.progress.firstOpenMission()
  );

  /** "Give up" in two taps. */
  private readonly giveUpTap = armedTap<true>();
  /** True while the first tap on "Give up" waits for the second. */
  public readonly giveUpArmed = computed(() => this.giveUpTap.armed() !== null);

  /** Opens one of the menu screens. */
  public show(screen: MenuScreen): void {
    if (screen !== this.screen()) {
      this.sound.navigate();
    }
    this.screen.set(screen);
    this.settingsPage.set(null);
  }

  /** Opens a page of the settings from their overview. */
  public openSettingsPage(page: SettingsPage): void {
    this.sound.navigate();
    this.settingsPage.set(page);
  }

  /**
   * Goes back from the open screen to where it was opened (`parentScreen`)
   * - from a page of the settings to their overview.
   */
  public back(): void {
    if (this.onSettingsPage()) {
      this.sound.navigate();
      this.settingsPage.set(null);
      return;
    }
    this.show(parentScreen(this.screen()));
  }

  /** True while a page of the settings is open, not their overview. */
  private onSettingsPage(): boolean {
    return this.screen() === 'settings' && this.settingsPage() !== null;
  }

  /** Opens a new game on its first step. */
  public openNewGame(): void {
    this.newGameEntry.set({ kind: this.playKind(), step: 'mode' });
    this.show('new-game');
    // Today's ranked attempts and runs left, for the daily and endless -
    // read once each visit, which picking a mode then takes from.
    void this.ranked.refresh();
  }

  /** Opens a new game on a mode's step, as a way in from elsewhere. */
  public openNewGameOn(entry: NewGameEntry & { kind: PlayKind }): void {
    this.setPlayKind(entry.kind);
    this.newGameEntry.set(entry);
    this.show('new-game');
  }

  /**
   * Sets the game up for a mode: who plays, and whether the ladder's locks
   * apply - the campaign service keeps the next match on an open ladder
   * level while they do.
   */
  public setPlayKind(kind: PlayKind): void {
    this.lastKind.set(kind);
    if (kind !== 'online') {
      // Another mode is no online match.
      this.gameStateService.leaveOnline();
    }
    const opponent = opponentOf(kind);
    if (opponent !== null) {
      this.gameStateService.setMode(opponent);
    }
    if (kind === 'campaign' || kind === 'free') {
      this.settings.set('freePlay', kind === 'free');
    }
    if (kind === 'daily' || kind === 'endless') {
      void this.ranked.refresh(false);
    }
  }

  /**
   * Starts what a new game set up: a match, the daily level, a run or a
   * training mission.
   */
  public startNewGame(kind: PlayKind): void {
    // The host's online start stays in step with the lockstep's own starts.
    if (kind === 'online') {
      this.startGame();
      return;
    }
    this.startOnTap(
      () => {
        switch (kind) {
          case 'daily':
            return this.playDaily();
          case 'endless':
            return this.playEndless();
          case 'training':
            return this.playMission(this.missionId());
          default:
            return this.startGame();
        }
      },
      () => this.filmBefore(kind, this.store.levelId())
    );
  }

  /** Picks a training mission for the next start. */
  public pickMission(id: MissionId): void {
    this.pickedMission.set(id);
  }

  /** Starts a training mission's match. */
  public playMission(id: MissionId): void {
    if (this.resetting()) {
      return;
    }
    this.pickedMission.set(id);
    this.gameStateService.leaveOnline();
    this.gameStateService.playMission(id);
    this.startGame();
  }

  /** Opens the training's missions, from the main menu. */
  public openTraining(): void {
    // Offers the first mission still to do.
    this.pickedMission.set(null);
    this.openNewGameOn({ kind: 'training', step: 'level' });
  }

  /**
   * Starts a new endless run, on its first level - a ranked one (ADR 0012)
   * where ranked play is offered and wanted: its match 0 declared first.
   */
  public async playEndless(): Promise<void> {
    if (this.resetting() || this.declaring()) {
      return;
    }
    this.gameStateService.leaveOnline();
    if (this.ranked.wants('endless', this.settings.value('ranked'))) {
      const moves = this.stageMoves;
      const start = await this.whileDeclaring(() => this.ranked.startRun());
      if (this.movedSince(moves)) {
        return;
      }
      this.gameStateService.startEndless(start);
    } else {
      this.gameStateService.startEndless();
    }
    await this.startWhenArenaReady();
  }

  /**
   * Starts a match on today's daily level, against the computer - a ranked
   * attempt (ADR 0012) where ranked play is offered and wanted, declared
   * first: it then plays the ranked setup from the declared seed.
   */
  public async playDaily(): Promise<void> {
    // Not while the last match still turns to dust - the reset would end it.
    if (this.resetting() || this.declaring()) {
      return;
    }
    this.gameStateService.leaveOnline();
    // A ranked attempt plays its own day's level, past midnight too.
    const day = this.progress.daily().day;
    if (this.ranked.wants('daily', this.settings.value('ranked'))) {
      const moves = this.stageMoves;
      const attempt = await this.whileDeclaring(() =>
        this.ranked.declareDaily()
      );
      if (this.movedSince(moves)) {
        return;
      }
      this.gameStateService.playDaily(day, attempt);
    } else {
      this.gameStateService.playDaily(day);
    }
    await this.startWhenArenaReady();
  }

  /**
   * On with the endless run after a match: the next match of a ranked run
   * declared first - should that fail, the rest of the run plays unranked.
   * A run that is over starts anew.
   */
  public async continueRun(): Promise<void> {
    const { endless, endlessRanked } = this.store.snapshot();
    if (endless === null || isRunOver(endless)) {
      await this.playEndless();
      return;
    }
    const moves = this.stageMoves;
    const next =
      endlessRanked === null
        ? null
        : await this.whileDeclaring(() =>
            this.ranked.declareRunMatch(endlessRanked)
          );
    if (this.movedSince(moves)) {
      return;
    }
    this.gameStateService.continueEndless(next);
    await this.startWhenArenaReady();
  }

  /** Starts a match on the furthest level the campaign ladder has opened. */
  public continueCampaign(): void {
    this.startOnTap(
      () => this.playFurthestLevel(),
      () => this.filmBefore('campaign', this.campaign.furthestLevel())
    );
  }

  /**
   * The campaign's next match, on the furthest level open, at once - a
   * campaign match even after free play, so on the ladder and in the level's
   * own arena (#3361).
   */
  public playFurthestLevel(): void {
    this.setPlayKind('campaign');
    this.gameStateService.setLevel(this.campaign.furthestLevel());
    this.startGame();
  }

  /** Starts a match against the ghost of the run someone shared. */
  public fightChallenge(): void {
    const run = this.store.challenge();
    if (run === null || this.resetting()) {
      return;
    }
    this.startOnTap(() => {
      // A reset may have begun in the frame the spinner took.
      if (this.resetting()) {
        return;
      }
      this.dismissChallenge();
      this.gameStateService.leaveOnline();
      this.gameStateService.playGhost(run);
      this.startGame();
    });
  }

  public dismissChallenge(): void {
    this.store.update({ challenge: null });
  }

  /**
   * The ranked match's way out, which has no pause menu: the first tap
   * arms it for a few seconds, the second gives the match up - its
   * attempt then counts as played.
   */
  public giveUp(): void {
    if (this.giveUpTap.tap(true)) {
      this.quitToMenu();
    }
  }

  /** Gives the match up and returns to the main menu. */
  public quitToMenu(): void {
    this.screen.set('menu');
    this.gameStateService.endSeries();
    this.resetGame();
  }

  /**
   * Clears the arena and starts a fresh match. The tap on Start is the one
   * gesture nearly every session makes, so it also takes the screen.
   */
  public startGame(): void {
    this.stageMoves++;
    // A match started from the level choice backs out to the main menu.
    this.screen.set('menu');
    // A first tap on "Give up" in the match before does not carry over.
    this.giveUpTap.disarm();
    this.stageFullscreen.requestNative();
    this.sound.matchStart(levelMusic(this.hud.level().id));
    this.haptics.matchStart();
    this.stageFrame.newMatch();
    this.arenaStage.newMatch();
    this.gameStateService.startMatch(this.arenaStage.arena());
    // The countdown shows the new match's start, not the last board.
    if (this.hud.countingDown()) {
      this.arenaStage.draw();
    }
  }

  /** Toggles pause - the touch equivalent of the P key. */
  public togglePause(): void {
    // A ranked match plays through: the music too. A countdown has no pause.
    if (
      this.hud.countingDown() ||
      (!this.hud.paused() && !this.hud.canPause())
    ) {
      return;
    }
    this.stageFullscreen.requestNative();
    if (this.hud.paused()) {
      this.sound.resume();
    } else {
      this.sound.pause();
    }
    this.haptics.tap();
    this.gameStateService.togglePause();
  }

  /**
   * Pauses, vaporizes the canvas and returns to the start screen - giving
   * an online match up, which the other device then wins.
   */
  public resetGame(): void {
    this.gameStateService.leaveOnline();
    this.resetGame$().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
  }

  /**
   * Turns the ended match's arena to dust, its result showing only once the
   * effect is over - whatever it came to, so the result always comes. The
   * reset after it plays no second effect (`ArenaStage.dissolve`).
   *
   * An `epilogue` - the film the match earned - plays once the dust
   * settled, and the result shows after it, however it ended.
   */
  public dissolveArena(epilogue: (() => Promise<unknown>) | null = null): void {
    this.dissolving.set(true);
    const dust = this.arenaStage.dissolve();
    (epilogue === null ? dust : concat(dust, defer(epilogue)))
      .pipe(
        finalize(() => this.dissolving.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }

  /**
   * Pauses, vaporizes the canvas and returns to the start screen, completing
   * once the arena is clear again - after a match end's dissolve without a
   * second effect, once that one is over.
   *
   * The reset hangs off the effect being over (`effectOver`): an effect that
   * fails - even at once, while `ArenaStage.vaporize` sets it up - is over
   * too, the error logged and the reset going on, so `resetting` never
   * sticks.
   */
  public resetGame$(): Observable<void> {
    return effectOver(() => {
      this.stageMoves++;
      this.resetting.set(true);
      this.gameStateService.pause();
      return this.arenaStage.vaporize();
    }).pipe(
      tap(() => {
        // The effect has just faded the container back in.
        this.arenaStage.hideUntilPainted();
        try {
          this.gameStateService.reset();
        } finally {
          // Whatever the reset came to (a GPU simulation may fail to set
          // up again), the stage gets its menu back and what waited for the
          // clear arena goes on; the error goes on. The signal first, so
          // the change detection it schedules is registered before the
          // repaint's animation frame.
          this.resetting.set(false);
          afterNextRender(() => this.arenaStage.stageRenderedAfterReset(), {
            injector: this.injector,
          });
          this.arenaStage.draw();
          this.cleared.next();
        }
      }),
      map(() => undefined)
    );
  }

  /**
   * True when another match started or a reset began since the stage stood
   * at `moves` - or a match is on or being reset now: a start that waited
   * is void then, rather than ending or replacing that match.
   */
  private movedSince(moves: number): boolean {
    return this.stageMoves !== moves || this.hud.running() || this.resetting();
  }

  /**
   * True while the stage is not the player's to start a match on: the work
   * of an earlier tap waits behind the busy spinner, or a film covers the
   * menu a tap got through to.
   */
  private stageTaken(): boolean {
    return this.busy.active() || this.films.showing() !== null;
  }

  /** What `declare` comes to, with the declaring note up meanwhile. */
  private async whileDeclaring<T>(declare: () => Promise<T>): Promise<T> {
    this.declaring.set(true);
    try {
      return await declare();
    } finally {
      this.declaring.set(false);
    }
  }

  /**
   * Starts a match once `before` - a film begun on the tap that starts it -
   * is over, however it ended; at once without one. Nothing starts where
   * the stage moved on meanwhile, as with an online start that came in or
   * another reset, or is gone: the player left the game while the film
   * played.
   */
  public startAfter(before: Promise<unknown> | null, start: () => void): void {
    if (before === null) {
      start();
      return;
    }
    const moves = this.stageMoves;
    void before.then(() => {
      // The busy indicator, the game's state and its sound outlive the
      // stage: a start after it would play a match nobody sees.
      if (!this.destroyRef.destroyed && !this.movedSince(moves)) {
        start();
      }
    });
  }

  /**
   * Starts the match once the arena is laid out for it: a ranked match
   * plays the online grid, whose canvas the arena view builds a moment
   * after the grid changed. Waits a little at most, and starts nothing
   * when another match started meanwhile.
   */
  private async startWhenArenaReady(): Promise<void> {
    const moves = this.stageMoves;
    await this.arenaStage.whenReady();
    if (this.movedSince(moves)) {
      return;
    }
    this.startGame();
  }

  /**
   * Starts a match from a tap: the stage takes the screen on the tap
   * itself, the one moment every browser allows it, and the match is set
   * up behind the busy spinner (`StageBusy`), until it runs.
   *
   * A `prelude` - the film due before the match ({@link filmBefore}) -
   * plays before that, begun on the same tap, so the browser lets it have
   * its sound, and the match starts after it ({@link startAfter}). The
   * mirror of the epilogue {@link dissolveArena} takes.
   */
  private startOnTap(
    start: () => void | Promise<void>,
    prelude: Prelude | null = null
  ): void {
    // A tap on a stage that is taken is dropped, and takes no screen
    // either.
    if (this.stageTaken()) {
      return;
    }
    this.stageFullscreen.requestNative();
    this.startAfter(prelude?.() ?? null, () => this.busy.run(start));
  }

  /**
   * The film due before a match of `kind` on the level `levelId`, begun
   * now - null for none: the tutorial where it is due (`TutorialFilm`),
   * else the film of the level's boss (`BossFilm`). One film per start: a
   * new player who picks a boss level in free play has the tutorial
   * first, and the boss's film before the next match on its level.
   */
  private filmBefore(kind: PlayKind, levelId: string): Promise<void> | null {
    return (
      this.tutorialFilm.beforeMatch({ kind, mission: this.missionId() }) ??
      this.bossFilm.beforeMatch({ kind, levelId })
    );
  }
}
