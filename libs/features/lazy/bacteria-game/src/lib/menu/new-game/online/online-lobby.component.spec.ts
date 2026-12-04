import { signal } from '@angular/core';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { BehaviorSubject } from 'rxjs';
import { MATCH_LEVELS } from '@wolsok/feat-shared-bacteria-engine';
import { type FeatureToggleStates } from '@wolsok/feat-shared-bacteria-engine/cloud';
import { FakeGameAccount } from '../../../../testing/fake-game-account';
import { FakeGameModeration } from '../../../../testing/fake-game-moderation';
import { I18nService } from '../../../i18n/i18n.service';
import {
  MatchLevel,
  MatchmakerService,
  MatchmakingState,
} from '../../../net/matchmaker.service';
import { IDLE_LOBBY, OnlineLobby } from '../../../net/online-match.service';
import { GameSettingsService } from '../../../settings.service';
import { GameAccount } from '../../../storage/game-account';
import { provideFakeGameCloud } from '../../../../testing/fake-game-cloud';
import { provideGameToggles } from '../../../../testing/fake-game-toggles';
import { OnlineLobbyComponent } from './online-lobby.component';

describe('OnlineLobbyComponent', () => {
  let moderation: FakeGameModeration;

  beforeEach(() => {
    TestBed.resetTestingModule();
    moderation = new FakeGameModeration();
    TestBed.configureTestingModule({
      providers: [
        { provide: GameAccount, useValue: new FakeGameAccount('ada') },
        provideFakeGameCloud({ moderation }),
      ],
    });
  });

  function render(
    lobby: Partial<OnlineLobby>,
    colonyNames: readonly [string, string] | null = null
  ): HTMLElement {
    const fixture = TestBed.createComponent(OnlineLobbyComponent);
    fixture.componentRef.setInput('lobby', { ...IDLE_LOBBY, ...lobby });
    fixture.componentRef.setInput('colonyNames', colonyNames);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  const text = (host: HTMLElement) =>
    host.textContent?.replace(/\s+/g, ' ').trim();

  it('offers to open a match or join one with a code', () => {
    const host = render({});

    expect(text(host)).toContain('Play with a code');
    expect(text(host)).toContain('Open a match');
  });

  it('shows the room the players share once connected', () => {
    const host = render({ phase: 'connected', role: 'host' });

    expect(host.querySelector('feat-lazy-bac-game-online-room')).not.toBeNull();
  });

  it('shows no room before the opponent is there', () => {
    const host = render({ phase: 'waiting', role: 'host', code: 'K7QPXM' });

    expect(host.querySelector('feat-lazy-bac-game-online-room')).toBeNull();
  });

  it('offers no online play while a ban holds, and says so', () => {
    moderation.banFor(null);
    const host = render({});

    expect(text(host)).toContain(
      'Online play is not available while your account is suspended.'
    );
    expect(text(host)).not.toContain('Open a match');
  });

  it('names the colony the player steers, and the notice', () => {
    const host = render(
      {
        phase: 'connected',
        role: 'guest',
        notice: { key: 'online.notices.opponentLeft' },
      },
      ['Orange', 'Blue']
    );

    expect(text(host)).toContain('Connected - you play Blue.');
    expect(text(host)).toContain('Your opponent left.');
  });

  it('speaks German', () => {
    // The settings first, which would restore the browser's language.
    TestBed.inject(GameSettingsService);
    TestBed.inject(I18nService).setLanguage('de');
    const host = render(
      {
        phase: 'connected',
        role: 'guest',
        notice: { key: 'online.notices.lost' },
      },
      ['Orange', 'Blue']
    );

    expect(text(host)).toContain('Verbunden – du spielst Blau.');
    expect(text(host)).toContain(
      'Die Verbindung zu deinem Gegner ist abgebrochen.'
    );
    expect(text(host)).toContain('Verlassen');
  });

  describe('the level the matchmaking asks for', () => {
    let matchmaker: {
      available: boolean;
      enabled: ReturnType<typeof signal<boolean>>;
      state: ReturnType<typeof signal<MatchmakingState>>;
      matchLevel: ReturnType<typeof signal<MatchLevel | null>>;
      setLevel: jest.Mock;
      find: jest.Mock;
      cancel: jest.Mock;
    };
    const hourglass = MATCH_LEVELS.find(({ id }) => id === 'hourglass');

    beforeEach(() => {
      localStorage.clear();
      matchmaker = {
        available: true,
        enabled: signal(true),
        state: signal<MatchmakingState>('idle'),
        matchLevel: signal<MatchLevel | null>(null),
        setLevel: jest.fn(),
        find: jest.fn(),
        cancel: jest.fn(),
      };
      TestBed.configureTestingModule({
        imports: [NoopAnimationsModule],
        providers: [{ provide: MatchmakerService, useValue: matchmaker }],
      });
    });

    /** The level select of an idle lobby. */
    async function levelSelect(): Promise<{
      host: HTMLElement;
      select: MatSelectHarness;
    }> {
      const fixture = TestBed.createComponent(OnlineLobbyComponent);
      fixture.componentRef.setInput('lobby', IDLE_LOBBY);
      const select = await TestbedHarnessEnvironment.loader(fixture).getHarness(
        MatSelectHarness.with({ selector: '.match-level mat-select' })
      );
      return { host: fixture.nativeElement, select };
    }

    it('offers any level first, and asks for any level by default', async () => {
      const { host, select } = await levelSelect();

      expect(host.querySelector('.match-level')?.textContent).toContain(
        'Level'
      );
      expect(await select.getValueText()).toBe('Any level');
      expect(
        host.querySelector('.match-level ~ button.find')?.textContent
      ).toContain('Find an opponent');
      expect(matchmaker.setLevel).toHaveBeenLastCalledWith(null);
    });

    it('lists the levels that play online, and keeps the one picked', async () => {
      const { select } = await levelSelect();
      await select.open();

      const names = await Promise.all(
        (await select.getOptions()).map((option) => option.getText())
      );
      expect(hourglass).toBeDefined();
      expect(names).toHaveLength(MATCH_LEVELS.length + 1);
      expect(names[0]).toBe('Any level');
      // Under the level map's names, without the ladder's numbers.
      expect(names).toContain('Hourglass');
      expect(names.some((name) => /\d/.test(name))).toBe(false);
      await select.clickOptions({ text: 'Hourglass' });

      expect(TestBed.inject(GameSettingsService).value('matchLevel')).toBe(
        hourglass?.id
      );
      expect(matchmaker.setLevel).toHaveBeenLastCalledWith(hourglass?.id);
    });

    it('says which level the match is on, and whose choice it was', () => {
      matchmaker.state.set('found');
      matchmaker.matchLevel.set({ levelId: 'hourglass', reason: 'yours' });
      const fixture = TestBed.createComponent(OnlineLobbyComponent);
      fixture.componentRef.setInput('lobby', {
        ...IDLE_LOBBY,
        phase: 'connecting',
        role: 'guest',
        auto: true,
      });
      fixture.detectChanges();
      const host: HTMLElement = fixture.nativeElement;
      expect(text(host)).toContain('Level: Hourglass (your choice)');

      matchmaker.matchLevel.set({ levelId: 'hourglass', reason: 'theirs' });
      fixture.detectChanges();
      expect(text(host)).toContain("Level: Hourglass (opponent's choice)");

      matchmaker.matchLevel.set({ levelId: 'hourglass', reason: 'random' });
      fixture.detectChanges();
      expect(text(host)).toContain('Level: Hourglass (random)');
    });

    it('says nothing of a level for a match opened with a code', () => {
      matchmaker.matchLevel.set({ levelId: 'hourglass', reason: 'yours' });
      const host = render({ phase: 'connected', role: 'host', auto: false });

      expect(text(host)).not.toContain('Level:');
    });

    it('speaks German', async () => {
      // The settings first, which would restore the browser's language.
      TestBed.inject(GameSettingsService);
      TestBed.inject(I18nService).setLanguage('de');
      matchmaker.matchLevel.set({ levelId: 'hourglass', reason: 'theirs' });

      const { select } = await levelSelect();
      expect(await select.getValueText()).toBe('Beliebiges Level');

      const matched = render({
        phase: 'connected',
        role: 'guest',
        auto: true,
      });
      expect(text(matched)).toContain('Level: Sanduhr (Wahl deines Gegners)');
    });
  });

  describe('while the owner has paused matchmaking', () => {
    let toggles: BehaviorSubject<Partial<FeatureToggleStates>>;
    let matchmaker: MatchmakerService;

    beforeEach(() => {
      localStorage.clear();
      toggles = new BehaviorSubject<Partial<FeatureToggleStates>>({});
      TestBed.configureTestingModule({
        providers: [provideGameToggles(toggles)],
      });
      matchmaker = TestBed.inject(MatchmakerService);
      // A build with the cloud: the matchmaking itself would run.
      Object.defineProperty(matchmaker, 'available', { value: true });
    });

    const find = (host: HTMLElement) => host.querySelector('button.find');

    it('offers "Find an opponent" while it runs', () => {
      const host = render({});

      expect(find(host)?.textContent).toContain('Find an opponent');
      expect(host.querySelector('.match-level')).not.toBeNull();
      expect(host.querySelector('.matchmaking-paused')).toBeNull();
    });

    it('says random matches are paused and points to a code instead', () => {
      toggles.next({ matchmaking: 'off' });
      const host = render({});

      expect(find(host)).toBeNull();
      expect(host.querySelector('.match-level')).toBeNull();
      expect(text(host)).toContain(
        'Random matches are paused for now. Play a friend with a code instead.'
      );
      expect(text(host)).toContain('Open a match');
    });

    it('takes the pause back when switched on again, in German too', () => {
      toggles.next({ matchmaking: 'off' });
      TestBed.inject(GameSettingsService);
      TestBed.inject(I18nService).setLanguage('de');
      const fixture = TestBed.createComponent(OnlineLobbyComponent);
      fixture.componentRef.setInput('lobby', IDLE_LOBBY);
      fixture.detectChanges();
      const host: HTMLElement = fixture.nativeElement;
      expect(text(host)).toContain('Zufällige Matches sind gerade pausiert.');

      toggles.next({ matchmaking: 'on' });
      fixture.detectChanges();

      expect(find(host)?.textContent).toContain('Gegner finden');
      expect(matchmaker.enabled()).toBe(true);
    });
  });
});
