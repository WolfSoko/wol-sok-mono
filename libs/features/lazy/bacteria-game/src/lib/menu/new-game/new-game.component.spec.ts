import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ControlBindings } from '../../controls/control-bindings.service';
import { DEFAULT_CONTROL_BINDINGS } from '../../controls/control-bindings';
import { EvolutionService } from '../../evolution.service';
import { FilmScreen } from '../../films/film-screen';
import { I18nService } from '../../i18n/i18n.service';
import { getLevel, LEVELS } from '@wolsok/feat-shared-bacteria-engine';
import {
  drawPreviews,
  fakePreviewUrl,
  provideFakePreviews,
} from '../../../testing/fake-preview-renderer';
import { levelColors } from './menu-cards';
import { NewGameComponent } from './new-game.component';
import type { NewGameEntry } from '../../flow/play-modes';
import type { RankedOffer } from '../../ranked/ranked.service';

describe('NewGameComponent', () => {
  let fixture: ComponentFixture<NewGameComponent>;

  // The stage's own, which the training's film button takes.
  beforeEach(() => TestBed.configureTestingModule({ providers: [FilmScreen] }));

  const DAILY = {
    levelId: 'gen:corridor:42:5',
    attemptsLeft: 3,
    streak: 0,
  };

  async function render(
    inputs: Record<string, unknown> = {}
  ): Promise<HTMLElement> {
    fixture = TestBed.createComponent(NewGameComponent);
    fixture.componentRef.setInput('difficulty', 'normal');
    fixture.componentRef.setInput('levelId', LEVELS[0].id);
    fixture.componentRef.setInput('daily', DAILY);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await settle();
    return fixture.nativeElement;
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function host(): HTMLElement {
    return fixture.nativeElement;
  }

  /** The button whose text contains this. */
  function button(text: string): HTMLButtonElement {
    const found = Array.from(
      host().querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.includes(text));
    if (found === undefined) {
      throw new Error(`no button "${text}"`);
    }
    return found;
  }

  function stepLabels(): string[] {
    return Array.from(host().querySelectorAll('.mat-step-label')).map(
      (label) => label.textContent?.trim() ?? ''
    );
  }

  describe('the arena (#3361)', () => {
    function arenaSelect(): HTMLElement | null {
      return host().querySelector('feat-lazy-bac-game-arena-select');
    }

    it.each(['free', 'daily', 'endless', 'training', 'two-players'] as const)(
      'offers the arena on the briefing in %s',
      async (kind) => {
        await render({ entry: { kind, step: 'start' } });

        expect(arenaSelect()?.textContent).toContain('Each level its own');
      }
    );

    it('offers none in the campaign, whose levels keep their own', async () => {
      await render({ entry: { kind: 'campaign', step: 'start' } });

      expect(host().querySelector('.start-step')).not.toBeNull();
      expect(arenaSelect()).toBeNull();
    });

    it('offers none above the online lobby: the room has the host pick it', async () => {
      await render({ entry: { kind: 'online', step: 'start' } });

      expect(arenaSelect()).toBeNull();
    });

    it('shows the arena picked, and the locks', async () => {
      await render({
        entry: { kind: 'free', step: 'start' },
        arena: LEVELS[2].id,
        arenaLocks: { [LEVELS[3].id]: 'locked' },
      });

      expect(arenaSelect()?.textContent).not.toContain('Each level its own');
      const select = fixture.debugElement.query(
        (element) => element.name === 'feat-lazy-bac-game-arena-select'
      );
      expect(select.componentInstance.value()).toBe(LEVELS[2].id);
      expect(select.componentInstance.locks()).toEqual({
        [LEVELS[3].id]: 'locked',
      });
    });

    it('shows the briefing in the arena picked, earned, and not in the campaign', async () => {
      const details = () =>
        host().querySelector<HTMLElement>('.details')?.style;
      const preview = () =>
        fixture.debugElement.query(
          (element) => element.name === 'feat-lazy-bac-game-level-preview'
        )?.componentInstance;
      TestBed.configureTestingModule({ providers: [provideFakePreviews()] });
      await render({
        entry: { kind: 'free', step: 'start' },
        arena: LEVELS[2].id,
      });

      expect(details()?.getPropertyValue('--level-floor')).toBe(
        levelColors(LEVELS[2].id).floor
      );
      expect(preview()?.arena()).toBe(LEVELS[2].id);

      fixture.componentRef.setInput('arenaLocks', { [LEVELS[2].id]: 'locked' });
      await settle();
      expect(details()?.getPropertyValue('--level-floor')).toBe(
        levelColors(LEVELS[0].id).floor
      );
      expect(preview()?.arena()).toBeNull();
    });

    it("shows the campaign briefing in the level's own arena", async () => {
      await render({
        entry: { kind: 'campaign', step: 'start' },
        arena: LEVELS[2].id,
      });

      expect(
        host()
          .querySelector<HTMLElement>('.details')
          ?.style.getPropertyValue('--level-floor')
      ).toBe(levelColors(LEVELS[0].id).floor);
    });

    it('reports the pick', async () => {
      await render({ entry: { kind: 'free', step: 'start' } });
      const picks: (string | null)[] = [];
      fixture.componentInstance.arenaChange.subscribe((arena) =>
        picks.push(arena)
      );
      const select = fixture.debugElement.query(
        (element) => element.name === 'feat-lazy-bac-game-arena-select'
      );

      select.componentInstance.pick.emit(LEVELS[2].id);

      expect(picks).toEqual([LEVELS[2].id]);
    });
  });

  it('opens on the modes, each with where the player stands in it', async () => {
    await render({
      openLevels: 5,
      endlessBest: 4,
      training: { steer: '2026-10-24' },
    });

    const modes = Array.from(host().querySelectorAll('.mode')).map(
      (mode) => mode.textContent ?? ''
    );
    expect(modes).toHaveLength(7);
    expect(modes[0]).toContain('1 of 5 missions done');
    expect(modes[1]).toContain(`5 of ${LEVELS.length} levels open`);
    expect(modes[2]).toContain('3 of 3 attempts left');
    expect(modes[3]).toContain('best 4');
    expect(stepLabels()).toEqual(['Mode', 'Level', 'Start']);
  });

  it('offers the film of the first two missions above the training’s list', async () => {
    const films = TestBed.inject(FilmScreen);
    films.attach();
    await render({
      entry: { kind: 'training', step: 'level' } satisfies NewGameEntry,
    });
    const offer = host().querySelector('.missions-film');

    expect(offer?.textContent).toContain('The film to missions 1 and 2.');
    const watch = offer?.querySelector('button');
    expect(watch?.getAttribute('aria-label')).toBe('Watch: Move and eat');
    // Before the missions it is for, not among them.
    expect(
      offer?.compareDocumentPosition(host().querySelector('.mission')!)
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    watch?.click();

    expect(films.showing()?.id).toBe('tutorial');
  });

  it('names those missions in German too', async () => {
    TestBed.inject(I18nService).setLanguage('de');
    await render({
      entry: { kind: 'training', step: 'level' } satisfies NewGameEntry,
    });

    const offer = host().querySelector('.missions-film');
    expect(offer?.textContent).toContain('Der Film zu Mission 1 und 2.');
    expect(offer?.querySelector('button')?.getAttribute('aria-label')).toBe(
      'Ansehen: Bewegen und fressen'
    );
  });

  it('goes from the training to its missions, then to a briefing', async () => {
    await render({
      training: { steer: '2026-10-24' },
      entry: { kind: 'training', step: 'level' } satisfies NewGameEntry,
    });
    const missions = jest.fn();
    const starts = jest.fn();
    fixture.componentInstance.missionChange.subscribe((id) => {
      missions(id);
      fixture.componentRef.setInput('missionId', id);
    });
    fixture.componentInstance.start.subscribe(starts);

    const rows = Array.from(host().querySelectorAll('.mission')).map(
      (row) => row.textContent ?? ''
    );
    expect(rows).toHaveLength(5);
    expect(rows[0]).toContain('Done');
    expect(rows[1]).toContain('Up next');
    expect(host().querySelector('feat-lazy-bac-game-level-map')).toBeNull();

    button('Boost').click();
    await settle();

    expect(missions).toHaveBeenCalledWith('boost');
    const briefing = host().querySelector('.details')?.textContent ?? '';
    expect(briefing).toContain('Mission 3 of 5');
    expect(briefing).toContain('Eat 12 pellets and boost twice');
    expect(briefing).toContain('Space, or the boost pad');
    // The training picks its opponent: no difficulty to choose.
    expect(host().querySelector('.difficulty-picker')).toBeNull();
    expect(host().querySelector('.setup')?.textContent).toContain(
      'A training dummy'
    );

    button('Start Boost').click();
    expect(starts).toHaveBeenCalledWith('training');
  });

  describe('the training tips name the keys in force (#3327)', () => {
    async function briefing(missionId: 'steer' | 'boost'): Promise<string> {
      await render({
        entry: { kind: 'training', step: 'start' } satisfies NewGameEntry,
        missionId,
      });
      return host().querySelector('.mission-brief')?.textContent ?? '';
    }

    function rebind(): void {
      TestBed.inject(ControlBindings).set({
        left: {
          ...DEFAULT_CONTROL_BINDINGS.left,
          up: 'KeyI',
          left: 'KeyJ',
          down: 'KeyK',
          right: 'KeyL',
          boost: 'KeyQ',
        },
        right: { ...DEFAULT_CONTROL_BINDINGS.right, up: 'Numpad8' },
      });
    }

    it('with the default keys', async () => {
      expect(await briefing('steer')).toContain(
        'Drag on the arena, or use W A S D, the arrow keys or the stick.'
      );
      expect(await briefing('boost')).toContain(
        'Space, or the boost pad on a touchscreen.'
      );
    });

    it('after a rebind of either seat, and none of the old keys', async () => {
      rebind();

      const steer = await briefing('steer');
      expect(steer).toContain('or use I J K L, Num 8 ← ↓ → or the stick.');
      expect(steer).not.toContain('W A S D');
      expect(steer).not.toContain('arrow keys');
      const boost = await briefing('boost');
      expect(boost).toContain('Q, or the boost pad on a touchscreen.');
      expect(boost).not.toContain('Space');
    });

    it("as the keyboard's layout prints them (AZERTY)", async () => {
      const azerty = new Map([
        ['KeyW', 'z'],
        ['KeyA', 'q'],
      ]);
      Object.defineProperty(globalThis.navigator, 'keyboard', {
        configurable: true,
        value: { getLayoutMap: () => Promise.resolve(azerty) },
      });
      try {
        await briefing('steer');
        await settle();

        expect(host().querySelector('.mission-brief')?.textContent).toContain(
          'or use Z Q S D, the arrow keys or the stick.'
        );
      } finally {
        delete (globalThis.navigator as { keyboard?: unknown }).keyboard;
      }
    });

    it('in German', async () => {
      TestBed.inject(I18nService).setLanguage('de');

      expect(await briefing('steer')).toContain(
        'Zieh auf der Arena, oder nimm W A S D, die Pfeiltasten oder den Stick.'
      );
      expect(await briefing('boost')).toContain(
        'Leertaste, oder das Boost-Feld auf dem Touchscreen.'
      );

      rebind();

      expect(await briefing('steer')).toContain(
        'oder nimm I J K L, Num 8 ← ↓ → oder den Stick.'
      );
      expect(await briefing('boost')).toContain(
        'Q, oder das Boost-Feld auf dem Touchscreen.'
      );
    });
  });

  it('goes from the campaign to its levels, then to the start', async () => {
    await render({ locks: { [LEVELS[1].id]: 'Win Petri Dish to unlock' } });
    const kinds = jest.fn();
    const levels = jest.fn();
    fixture.componentInstance.kindChange.subscribe(kinds);
    fixture.componentInstance.levelChange.subscribe(levels);

    button('Campaign').click();
    await settle();
    // The ladder's locks hold in the campaign, and no generator is offered.
    expect(host().querySelector('feat-lazy-bac-game-level-map')).not.toBeNull();
    expect(host().querySelector('.generator')).toBeNull();
    expect(button('Corridors').disabled).toBe(true);

    button('Petri Dish').click();
    await settle();

    expect(kinds).toHaveBeenCalledWith('campaign');
    expect(levels).toHaveBeenCalledWith(LEVELS[0].id);
    expect(host().querySelector('.details')?.textContent).toContain(
      LEVELS[0].description
    );
    expect(button('Start Petri Dish')).toBeDefined();
  });

  it('offers the generator in free play, but no medallion for a rolled level', async () => {
    await render();

    button('Free play').click();
    await settle();
    expect(host().querySelector('.generator')).not.toBeNull();

    fixture.componentRef.setInput('levelId', 'gen:field:77:6');
    button('Next').click();
    await settle();
    expect(host().querySelector('.details-number')?.textContent).toContain(
      'Field · difficulty 6'
    );
    expect(host().querySelector('.best')).toBeNull();
  });

  it('skips the level choice for the daily level and briefs on it', async () => {
    await render();
    const started = jest.fn();
    fixture.componentInstance.start.subscribe(started);

    button('Daily level').click();
    await settle();

    expect(stepLabels()).toEqual(['Mode', 'Start']);
    expect(host().querySelector('.details')?.textContent).toContain(
      getLevel(DAILY.levelId).description
    );
    button('Start the daily level').click();
    expect(started).toHaveBeenCalledWith('daily');
  });

  it('starts an endless run without a level to brief on', async () => {
    await render({ endlessBest: 4 });
    const started = jest.fn();
    fixture.componentInstance.start.subscribe(started);

    button('Endless run').click();
    await settle();

    expect(host().querySelector('.details')?.textContent).toContain(
      'As deep as you can'
    );
    button('Start the run').click();
    expect(started).toHaveBeenCalledWith('endless');
  });

  it('sets two players up with a series, a head start and the rivalry', async () => {
    await render({
      entry: { kind: 'two-players', step: 'start' } satisfies NewGameEntry,
      colonyNames: ['Orange', 'Blue'],
      rivalry: [14, 9],
    });
    const series = jest.fn();
    const headStart = jest.fn();
    fixture.componentInstance.seriesLengthChange.subscribe(series);
    fixture.componentInstance.headStartChange.subscribe(headStart);

    button('Best of 3').click();
    button('Orange ++').click();

    expect(host().querySelector('.difficulty-picker')).toBeNull();
    expect(host().querySelector('.rivalry')?.textContent).toContain(
      'Orange 14 : 9 Blue'
    );
    expect(series).toHaveBeenCalledWith(3);
    expect(headStart).toHaveBeenCalledWith(-2);
  });

  it('opens an online match or joins one, and only the host starts', async () => {
    const lobby = {
      phase: 'idle' as const,
      role: null,
      code: null,
      notice: null,
    };
    await render({
      entry: { kind: 'online', step: 'start' } satisfies NewGameEntry,
      online: lobby,
      onlineAvailable: true,
      colonyNames: ['Orange', 'Blue'],
    });
    const hosted = jest.fn();
    const joined = jest.fn();
    const started = jest.fn();
    fixture.componentInstance.hostOnline.subscribe(hosted);
    fixture.componentInstance.joinOnline.subscribe(joined);
    fixture.componentInstance.start.subscribe(started);

    expect(host().querySelector('.start')).toBeNull();
    // The lobby comes first, with no level to pick or brief yet.
    expect(host().querySelector('feat-lazy-bac-game-level-map')).toBeNull();
    expect(host().querySelector('.details')).toBeNull();
    // Opening a match asks for no level: the room picks it once connected.
    button('Open a match').click();
    await settle();
    expect(hosted).toHaveBeenCalledTimes(1);
    expect(host().querySelector('feat-lazy-bac-game-level-map')).toBeNull();
    const input = host().querySelector<HTMLInputElement>('input[name="code"]');
    if (input === null) {
      throw new Error('no code input');
    }
    input.value = 'k7qpxm';
    input.dispatchEvent(new Event('input'));
    button('Join').click();
    expect(hosted).toHaveBeenCalled();
    expect(joined).toHaveBeenCalledWith('k7qpxm');

    fixture.componentRef.setInput('online', {
      ...lobby,
      phase: 'connected',
      role: 'guest',
    });
    await settle();
    expect(host().textContent).toContain('you play Blue');
    expect(host().querySelector('.start')).toBeNull();

    fixture.componentRef.setInput('online', {
      ...lobby,
      phase: 'connected',
      role: 'host',
    });
    await settle();
    button('Start').click();
    expect(started).toHaveBeenCalledWith('online');
  });

  it('waits with Start until the storage told what the player evolved', async () => {
    const settled = signal(false);
    TestBed.configureTestingModule({
      providers: [{ provide: EvolutionService, useValue: { settled } }],
    });
    await render({
      entry: { kind: 'campaign', step: 'start' } satisfies NewGameEntry,
    });

    const start = host().querySelector<HTMLButtonElement>('.start');
    expect(start?.disabled).toBe(true);

    settled.set(true);
    await settle();

    expect(start?.disabled).toBe(false);
  });

  it('shows the best medallion, what the next one needs, and the rules', async () => {
    await render({
      entry: { kind: 'free', step: 'start' } satisfies NewGameEntry,
      levelId: 'containment',
      medals: { containment: { normal: 'silver' } },
    });

    const details = host().textContent ?? '';
    expect(details).toContain('Silver medallion');
    expect(details).toContain('Gold needs a win within');
    const facts = Array.from(host().querySelectorAll('.fact')).map((fact) =>
      fact.textContent?.trim()
    );
    expect(facts).toEqual(['Agar', 'Antibiotic', 'Ice', 'Heat']);
  });

  it('names what the enemy evolved on the level and difficulty', async () => {
    await render({
      entry: { kind: 'campaign', step: 'start' } satisfies NewGameEntry,
      levelId: 'leviathan',
      difficulty: 'hard',
    });

    const line = host().querySelector('.enemy-evolution')?.textContent ?? '';
    expect(line).toContain('The enemy evolved:');
    expect(line).toContain('Venom Glands 3');
    expect(line).toContain('Cryo Pulse');
  });

  it('tells a plain enemy on the first levels, in German too', async () => {
    TestBed.inject(I18nService).setLanguage('de');
    await render({
      entry: { kind: 'campaign', step: 'start' } satisfies NewGameEntry,
      levelId: 'petri-dish',
    });

    expect(host().querySelector('.enemy-evolution')?.textContent).toContain(
      'Der Gegner hat sich noch nicht entwickelt.'
    );
  });

  it('names no evolution for the daily level', async () => {
    await render({
      entry: { kind: 'daily', step: 'start' } satisfies NewGameEntry,
    });

    expect(host().querySelector('.enemy-evolution')).toBeNull();
  });

  it('notes the clock of a timed level', async () => {
    await render({
      entry: { kind: 'free', step: 'start' } satisfies NewGameEntry,
      levelId: 'half-life',
    });

    expect(host().querySelector('.facts')?.textContent).toContain(
      'Timed · 2:30'
    );
  });

  it('steps back, and from the modes back to the menu', async () => {
    await render({
      entry: { kind: 'campaign', step: 'start' } satisfies NewGameEntry,
    });
    const back = jest.fn();
    fixture.componentInstance.back.subscribe(back);

    button('Back').click();
    await settle();
    expect(host().querySelector('feat-lazy-bac-game-level-map')).not.toBeNull();
    button('Back').click();
    await settle();
    expect(host().querySelector('.modes')).not.toBeNull();
    button('Menu').click();

    expect(back).toHaveBeenCalled();
  });

  it('notes the daily streak, and that the attempts are used', async () => {
    await render({ daily: { ...DAILY, attemptsLeft: 0, streak: 4 } });

    expect(host().querySelectorAll('.mode')[2].textContent).toContain(
      'Attempts used - practice until 00:00 UTC · 4-day streak'
    );
  });

  it('speaks German', async () => {
    TestBed.inject(I18nService).setLanguage('de');
    await render({
      entry: { kind: 'two-players', step: 'start' } satisfies NewGameEntry,
      colonyNames: ['Orange', 'Blue'],
      rivalry: [14, 9],
    });

    expect(stepLabels()).toEqual(['Modus', 'Level', 'Start']);
    expect(host().querySelector('.rivalry')?.textContent).toContain(
      'Orange 14 : 9 Blau'
    );
    expect(button('Blau ++')).toBeDefined();
    expect(button('Zurück')).toBeDefined();
  });

  it('briefs without a picture where previews are not drawn', async () => {
    await render({ entry: { kind: 'free', step: 'start' } });

    expect(host().querySelector('.details')).not.toBeNull();
    expect(host().querySelector('.details-preview')).toBeNull();
  });

  it('shows the map of the level it briefs on', async () => {
    TestBed.configureTestingModule({ providers: [provideFakePreviews()] });
    await render({
      entry: { kind: 'free', step: 'start' },
      levelId: 'expanse',
    });
    await drawPreviews();
    await settle();

    const preview = host().querySelector('.details .details-preview');
    expect(preview?.querySelector('img')?.getAttribute('src')).toBe(
      fakePreviewUrl('expanse')
    );
    expect(preview?.querySelector('img')?.getAttribute('alt')).toBe(
      `Map of ${host().querySelector('.details-title')?.textContent?.trim()}`
    );
    expect(preview?.querySelector('.size')?.textContent).toBe('2× map');
  });
});

describe('NewGameComponent ranked play', () => {
  let fixture: ComponentFixture<NewGameComponent>;
  const RANKED: RankedOffer = {
    on: true,
    open: true,
    lines: [
      { key: 'boards.ranked.left.daily', params: { left: 2, total: 3 } },
      { key: 'boards.ranked.setup' },
    ],
  };

  async function render(
    kind: 'daily' | 'endless',
    inputs: Record<string, unknown>
  ): Promise<HTMLElement> {
    fixture = TestBed.createComponent(NewGameComponent);
    fixture.componentRef.setInput('difficulty', 'hard');
    fixture.componentRef.setInput('levelId', LEVELS[0].id);
    fixture.componentRef.setInput('daily', {
      levelId: 'gen:corridor:42:5',
      attemptsLeft: 3,
      streak: 0,
    });
    fixture.componentRef.setInput('entry', {
      kind,
      step: 'start',
    } satisfies NewGameEntry);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  const text = (element: HTMLElement) =>
    element.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  it('shows the medallion of the normal difficulty a ranked attempt plays', async () => {
    const element = await render('daily', {
      rankedOffers: { daily: RANKED },
      medals: { 'gen:corridor:42:5': { normal: 'silver', hard: 'gold' } },
    });

    expect(text(element)).toContain('Silver medallion');
    expect(text(element)).not.toContain('Gold medallion');
  });

  it('shows no switch where ranked play is not offered', async () => {
    const element = await render('daily', { rankedOffers: { daily: null } });

    expect(element.querySelector('mat-slide-toggle')).toBeNull();
    expect(element.querySelector('.difficulty-picker')).not.toBeNull();
  });

  it('offers a ranked attempt with what is left, on the ranked setup', async () => {
    const element = await render('daily', { rankedOffers: { daily: RANKED } });

    expect(text(element)).toContain('Ranked attempt');
    expect(text(element)).toContain('Ranked attempts left today: 2 of 3.');
    // The ranked setup plays the normal computer, whatever is set.
    expect(element.querySelector('.difficulty-picker')).toBeNull();
    expect(text(element)).toContain(
      TestBed.inject(I18nService).t('game.difficulties.normal.description')
    );
  });

  it('tells the choice, and holds Start while the attempt is declared', async () => {
    const element = await render('endless', {
      rankedOffers: { endless: { ...RANKED, lines: [] } },
      declaring: true,
    });
    const choices: boolean[] = [];
    fixture.componentInstance.rankedChange.subscribe((on) => choices.push(on));

    expect(text(element)).toContain('Ranked run');
    const start = element.querySelector<HTMLButtonElement>('button.start');
    expect(start?.disabled).toBe(true);
    expect(start?.textContent).toContain('Declaring your ranked attempt');

    fixture.componentRef.setInput('declaring', false);
    fixture.detectChanges();
    element
      .querySelector<HTMLButtonElement>('mat-slide-toggle button')
      ?.click();

    expect(choices).toEqual([false]);
  });

  it('shows a closed switch with the reason', async () => {
    const element = await render('daily', {
      rankedOffers: {
        daily: {
          on: false,
          open: false,
          lines: [{ key: 'boards.ranked.used.daily' }],
        },
      },
    });

    expect(
      element.querySelector<HTMLButtonElement>('mat-slide-toggle button')
        ?.disabled
    ).toBe(true);
    expect(text(element)).toContain(
      'The three ranked attempts of today are used.'
    );
  });
});
