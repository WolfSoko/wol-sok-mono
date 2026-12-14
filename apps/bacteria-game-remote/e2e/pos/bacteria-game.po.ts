import { expect, Locator, Page } from '@playwright/test';

/** Where an element is on the screen, in CSS pixels. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Which of the game's films a device may start by itself: `none` of them,
 * the `tutorial` before the training's first missions and a new player's
 * first match, or `all` - the intro at the start and the boss films
 * before the boss levels as well, as on a device that has never opened
 * the game. The film of a bought weapon is no part
 * of it: a purchase asks for it, and no setting keeps it away.
 */
export type OwnFilms = 'none' | 'tutorial' | 'all';

/** The device a test plays on. */
export interface Device {
  /**
   * The films it may start by itself - `none` unless told: a film at the
   * start and before the first match would stand between nearly every
   * test and the menu it is about, and the browsers differ in whether
   * they can play one at all.
   */
  readonly films?: OwnFilms;
}

/** Where the game keeps the device's settings. */
const SETTINGS_KEY = 'bacteria-game.settings';

/** The boss films, as the device setting `bossFilmsSeen` names them. */
const BOSS_FILMS = ['meltdown', 'patientZero', 'leviathan'];

/**
 * The settings a device starts with, by the films it may start by itself:
 * the intro switched off, the tutorial and the boss films already shown. A
 * device that plays them `all` starts with nothing stored.
 */
const FILM_SETTINGS: Readonly<Record<OwnFilms, object | null>> = {
  none: { introFilm: false, tutorialFilmSeen: true, bossFilmsSeen: BOSS_FILMS },
  tutorial: { introFilm: false, bossFilmsSeen: BOSS_FILMS },
  all: null,
};

/** How long the retries of {@link BacteriaGamePo.skipFilm} take at most. */
const SKIP_FILM_TIMEOUT_MS = 15_000;

/**
 * How long the cloud may take to tell who plays: the guest is signed in
 * and Firestore has answered - seconds on a busy agent.
 */
const PROFILE_TIMEOUT_MS = 30_000;

/** The bacteria game page: the arena, its controls and the match setup. */
export class BacteriaGamePo {
  public readonly playArea: Locator;
  public readonly playCta: Locator;
  public readonly startCta: Locator;
  public readonly profileCta: Locator;
  public readonly friendsCta: Locator;
  /** The last step of a new game: the briefing, the opponent, Start. */
  public readonly startStep: Locator;
  public readonly nextCta: Locator;
  /** One step back in a new game. */
  public readonly stepBackCta: Locator;
  /** Lays the stage over the whole viewport. */
  public readonly fullscreenCta: Locator;
  /** Puts the stage back into the page. */
  public readonly exitFullscreenCta: Locator;
  public readonly difficultyPicker: Locator;
  public readonly boostCta: Locator;
  public readonly colonyNames: Locator;
  /** The stage, with the arena and a seat per player, in the page or not. */
  public readonly stage: Locator;
  /** The stage while it is laid over the whole viewport. */
  public readonly fullscreenStage: Locator;
  public readonly joysticks: Locator;
  public readonly colonyCta: Locator;
  public readonly settingsCta: Locator;
  public readonly helpCta: Locator;
  public readonly backCta: Locator;
  public readonly pauseCta: Locator;
  public readonly resumeCta: Locator;
  public readonly quitCta: Locator;
  public readonly menuTitle: Locator;
  /** The main menu's buttons in its top corner: account, sound, fullscreen. */
  public readonly menuHeader: Locator;
  /** The guest's way to sign in with Google, at the top of the main menu. */
  public readonly signInChip: Locator;
  public readonly muteCta: Locator;
  public readonly winner: Locator;
  public readonly unmuteCta: Locator;
  /**
   * The site's loading screen, while it still covers the game - as the
   * logo page after the intro too.
   */
  public readonly splash: Locator;
  /** The loading screen back as the logo page, after the intro. */
  public readonly logoPage: Locator;
  /** The film on the stage's screen, while one shows. */
  public readonly film: Locator;
  public readonly skipFilmCta: Locator;
  /** The films the device may start by itself. */
  private readonly films: OwnFilms;
  /** The device's settings, stored before its first visit. */
  private deviceSetUp: Promise<void> | null = null;

  constructor(
    private readonly page: Page,
    { films = 'none' }: Device = {}
  ) {
    this.films = films;
    this.playArea = page.locator('.stage .arena-canvas');
    this.playCta = page.getByRole('button', { name: /New game/ });
    this.startCta = page.getByRole('button', { name: /^Start / });
    this.profileCta = page.getByRole('button', {
      name: 'Profile',
      exact: true,
    });
    // The tile's name goes on with the friend requests waiting.
    this.friendsCta = page.getByRole('button', { name: /^Friends/ });
    this.startStep = page.locator('feat-lazy-bac-game-new-game .start-step');
    this.nextCta = page.getByRole('button', { name: /^Next/ });
    this.stepBackCta = page.getByRole('button', { name: 'Back', exact: true });
    this.fullscreenCta = page.getByRole('button', {
      name: 'Fullscreen',
      exact: true,
    });
    this.exitFullscreenCta = page.getByRole('button', {
      name: 'Exit fullscreen',
    });
    this.difficultyPicker = page.locator('.difficulty-picker');
    this.boostCta = page.getByRole('button', { name: /^Boost/ });
    this.colonyNames = page.locator('.colony-name');
    this.stage = page.locator('.stage');
    this.fullscreenStage = page.locator('.stage.fullscreen');
    this.joysticks = page.getByLabel(/^Joystick /);
    this.colonyCta = page.getByRole('button', { name: 'My Colony' });
    this.settingsCta = page.getByRole('button', { name: 'Settings' });
    this.helpCta = page.getByRole('button', { name: 'How to play' });
    this.backCta = page.getByRole('button', { name: 'Menu', exact: true });
    this.pauseCta = page.getByRole('button', { name: 'Pause', exact: true });
    this.resumeCta = page.getByRole('button', { name: 'Resume' });
    this.quitCta = page.getByRole('button', { name: 'Quit to menu' });
    this.menuTitle = page.locator('feat-lazy-bac-game-main-menu h1');
    this.menuHeader = page.locator('feat-lazy-bac-game-main-menu header.top');
    this.signInChip = page.locator('feat-lazy-bac-game-account-chip .sign-in');
    this.muteCta = page.getByRole('button', { name: 'Mute', exact: true });
    this.winner = page.locator('feat-lazy-bac-game-winner');
    this.unmuteCta = page.getByRole('button', { name: 'Unmute' });
    this.splash = page.locator('#bacteria-game-splash:not(.done)');
    this.logoPage = page.locator('#bacteria-game-splash.logo-page:not(.done)');
    this.film = page.locator('feat-lazy-bac-game-film-player .film');
    this.skipFilmCta = this.film.getByRole('button', { name: 'Skip' });
  }

  /**
   * Opens the game on the test's device ({@link Device}), whose settings
   * are stored before its first visit.
   */
  public async goto(path = '/'): Promise<void> {
    this.deviceSetUp ??= this.setUpDevice();
    await this.deviceSetUp;
    await this.page.goto(path);
  }

  /**
   * Stores the settings the device starts with. Only where it stores none
   * yet, so what a test changes survives a reload, and every later
   * navigation of the page starts the same way.
   */
  private async setUpDevice(): Promise<void> {
    const settings = FILM_SETTINGS[this.films];
    if (settings === null) {
      return;
    }
    await this.page.addInitScript(
      ([key, stored]) => {
        if (localStorage.getItem(key) === null) {
          localStorage.setItem(key, stored);
        }
      },
      [SETTINGS_KEY, JSON.stringify(settings)] as const
    );
  }

  /**
   * Waits until the game knows the player's profile: settings, progress,
   * account. The menu shows before that once the cloud has kept silent for
   * some seconds, and what the game does for a new player only - the
   * tutorial film - it does once it knows the player to be one.
   */
  public async whenProfileKnown(): Promise<void> {
    await expect(
      this.page.locator(
        'feat-lazy-bac-game-profile-curtain[data-profile="known"]'
      )
    ).toHaveCount(1, { timeout: PROFILE_TIMEOUT_MS });
  }

  /**
   * Skips the film on the screen with a tap, if there is one: a browser
   * that cannot play the film has let it go already. A tap in the film's
   * first moment does not count, so it taps until the film is gone.
   */
  public async skipFilm(): Promise<void> {
    await expect(async () => {
      if ((await this.film.count()) > 0) {
        await this.skipFilmCta.click({ timeout: 1_000 });
      }
      await expect(this.film).toHaveCount(0, { timeout: 1_000 });
    }).toPass({ timeout: SKIP_FILM_TIMEOUT_MS });
  }

  /** A level's card in the level choice, by the level's title. */
  public levelCard(title: string): Locator {
    return this.page
      .locator('.levels')
      .getByRole('button', { name: new RegExp(`^\\d+ ${title}\\b`) });
  }

  public async chooseLevel(title: string): Promise<void> {
    await this.levelCard(title).click();
  }

  /** A mode of a new game, by its name - "Campaign", "Two players". */
  public async chooseMode(name: string): Promise<void> {
    await this.page
      .locator('feat-lazy-bac-game-new-game .mode')
      .filter({ hasText: name })
      .click();
  }

  /** A new game in a mode, on to its start with the level it offers. */
  public async setUp(mode = 'Campaign'): Promise<void> {
    await this.playCta.click();
    await this.chooseMode(mode);
    await this.nextCta.click();
  }

  /** A new online game: straight to the lobby, which has no level step. */
  public async setUpOnline(): Promise<void> {
    await this.playCta.click();
    await this.chooseMode('Online');
  }

  /** Opens an online match from the lobby: the room picks its level later. */
  public async openMatch(): Promise<void> {
    await this.page.getByRole('button', { name: 'Open a match' }).click();
  }

  /** The room two connected players share, before and between matches. */
  public get room(): Locator {
    return this.page.locator('feat-lazy-bac-game-online-room');
  }

  /**
   * Picks the next online match's level in the room - the host's pick, the
   * guest's wish.
   */
  public async pickRoomLevel(title: string): Promise<void> {
    await this.room
      .locator('.picker')
      .getByRole('button', { name: new RegExp(`^\\d+ ${title}\\b`) })
      .click();
  }

  /** The guest's "I'm ready" in the room. */
  public get readyCta(): Locator {
    return this.room.locator('.ready-toggle');
  }

  /** A new campaign game, started on the level the ladder offers. */
  public async startMatch(): Promise<void> {
    await this.setUp();
    await this.startCta.click();
  }

  public async chooseDifficulty(name: RegExp): Promise<void> {
    await this.difficultyPicker.getByRole('radio', { name }).click();
  }

  /**
   * Opens a page of the settings from their overview: `display`, `sound`,
   * `controls`, `screen`, `matches`, `privacy`, `language`.
   */
  public async openSettingsPage(page: string): Promise<void> {
    await this.page.locator(`button.tile[data-page="${page}"]`).click();
  }

  /** A binding's button in Settings -> Controls: `left-boost`, `right-up`. */
  public binding(id: string): Locator {
    return this.page.locator(`[data-binding="${id}"]`);
  }

  /** Rebinds an action in Settings -> Controls to a key. */
  public async rebind(id: string, key: string): Promise<void> {
    await this.binding(id).click();
    await this.page.keyboard.press(key);
  }

  public async pressBoostKey(key: 'Space' | 'Enter'): Promise<void> {
    await this.page.keyboard.press(key);
  }

  /** The joystick zone of a seat: 0 at the left edge, 1 at the right one. */
  public joystick(seat: number): Locator {
    return this.joysticks.nth(seat);
  }

  /** The stick itself, shown under the finger while a zone is held. */
  public heldStick(seat: number): Locator {
    return this.joystick(seat).locator('.base:not(.idle)');
  }

  /** The seat's boost button. */
  public boostOf(seat: number): Locator {
    return this.page
      .locator('feat-lazy-bac-game-boost-pad')
      .nth(seat)
      .getByRole('button');
  }

  /** Where an element is on the screen; it must have a layout. */
  public async boxOf(locator: Locator): Promise<Box> {
    const box = await locator.boundingBox();
    if (box == null) {
      throw new Error('the element has no layout yet');
    }
    return box;
  }

  /** The middle of a box on the screen. */
  public centreOf(box: Box): { x: number; y: number } {
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  /**
   * Pushes a seat's joystick with a finger: touches down in the middle of
   * the zone, drags by the offset and stays there until {@link release}.
   */
  public async push(seat: number, dx: number, dy: number): Promise<void> {
    const { x, y } = this.centreOf(await this.boxOf(this.joystick(seat)));
    await this.page.mouse.move(x, y);
    await this.page.mouse.down();
    await this.page.mouse.move(x + dx, y + dy, { steps: 5 });
  }

  /** Picks a colour in the colour picker of a seat, by the seat's label. */
  public async chooseColor(seat: string, color: string): Promise<void> {
    await this.page
      .getByRole('radiogroup', { name: `Colour of ${seat}` })
      .getByRole('radio', { name: color })
      .click();
  }

  /**
   * Holds a seat's joystick with one finger and taps its boost button with a
   * second one - two touches at once, as two hands on a phone make them.
   */
  public async tapBoostWhileHoldingStick(seat: number): Promise<void> {
    const stick = await this.boxOf(this.joystick(seat));
    const boost = await this.boxOf(this.boostOf(seat));
    const cdp = await this.page.context().newCDPSession(this.page);
    const finger = { ...this.centreOf(stick), id: 1 };
    const pushed = { ...finger, x: finger.x + 30 };
    const tap = { ...this.centreOf(boost), id: 2 };
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      touchPoints: (typeof finger)[]
    ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });

    await touch('touchStart', [finger]);
    await touch('touchMove', [pushed]);
    await touch('touchStart', [pushed, tap]);
    await touch('touchEnd', [pushed]);
    await touch('touchEnd', []);
  }

  /**
   * The colour of the arena at a cell, read back off the canvas by drawing
   * it into another one - and whether it is the orange colony's.
   *
   * A WebGL canvas only holds its picture in the frame it was painted in, so
   * it is read in an animation frame, after the running game painted it.
   */
  public async arenaPixel(
    x: number,
    y: number
  ): Promise<{ r: number; g: number; b: number; orange: boolean }> {
    return this.playArea.evaluate(
      (canvas: HTMLCanvasElement, [cellX, cellY]) =>
        new Promise<{ r: number; g: number; b: number; orange: boolean }>(
          (resolve, reject) =>
            requestAnimationFrame(() => {
              const copy = document.createElement('canvas');
              copy.width = canvas.width;
              copy.height = canvas.height;
              const context = copy.getContext('2d');
              if (context == null) {
                reject(new Error('no 2d context for the copy'));
                return;
              }
              context.drawImage(canvas, 0, 0);
              const scale = canvas.width / 320;
              const [r, g, b] = context.getImageData(
                Math.floor((cellX + 0.5) * scale),
                Math.floor((cellY + 0.5) * scale),
                1,
                1
              ).data;
              resolve({ r, g, b, orange: r > 150 && b < 120 && r > g });
            })
        ),
      [x, y]
    );
  }

  /** The number of bacteria a colony has, as the stage bar shows it. */
  public async colonyCount(colony: number): Promise<number> {
    const text = await this.page
      .locator('.hud-colony .colony-count')
      .nth(colony)
      .innerText();
    return Number(text);
  }

  public async release(): Promise<void> {
    await this.page.mouse.up();
  }
}
