import { TestBed } from '@angular/core/testing';
import { MatButtonToggleHarness } from '@angular/material/button-toggle/testing';
import { MatSlideToggleHarness } from '@angular/material/slide-toggle/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { SimulationOverrideService } from '../../gpu-choice/simulation-override.service';
import { I18nService } from '../../i18n/i18n.service';
import { provideGameToggles } from '../../../testing/fake-game-toggles';
import {
  GameSettingsService,
  SETTINGS_STORAGE_KEY,
} from '../../settings.service';
import { SettingsComponent } from './settings.component';
import { FakeGameAccount } from '../../../testing/fake-game-account';
import { GameAccount } from '../../storage/game-account';
import { GlDebugService } from '../../gl-debug/gl-debug.service';
import { GAME_SUPPORT_OPTIONS } from '../../../testing/game-support-options';
import { GAME_SUPPORT } from '../../support/game-support';
import type { SettingsPage } from '../../flow/stage-screens';
import { StatsConsent } from '../../analytics/stats-consent.service';

describe('SettingsComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  async function render(page: SettingsPage | null = null) {
    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.componentRef.setInput('arenaSize', { width: 1280, height: 720 });
    fixture.componentRef.setInput('page', page);
    await fixture.whenStable();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const element: HTMLElement = fixture.nativeElement;
    return {
      fixture,
      text: () => element.textContent?.replace(/\s+/g, ' ') ?? '',
      toggle: (text: string, ancestor?: string) =>
        loader.getHarness(MatButtonToggleHarness.with({ text, ancestor })),
      slideToggle: (label: string) =>
        loader.getHarness(MatSlideToggleHarness.with({ label })),
    };
  }

  describe('the overview', () => {
    const tiles = (element: HTMLElement) =>
      [...element.querySelectorAll<HTMLButtonElement>('button.tile')].map(
        (tile) => tile.dataset['page']
      );

    it('offers a tile per page and no setting, in English', async () => {
      const { fixture, text } = await render();

      expect(text()).toContain('Settings');
      expect(text()).toContain('Menu');
      expect(tiles(fixture.nativeElement)).toEqual([
        'display',
        'sound',
        'controls',
        'screen',
        'matches',
        'language',
      ]);
      expect(text()).toContain('Sound, music, effects, vibration');
      expect(
        fixture.nativeElement.querySelector(
          'mat-button-toggle-group, mat-slide-toggle, mat-select'
        )
      ).toBeNull();
    });

    it('offers Privacy too where the game measures', async () => {
      TestBed.configureTestingModule({
        providers: [
          {
            provide: StatsConsent,
            useValue: { available: true, granted: () => false },
          },
        ],
      });
      const { fixture } = await render();

      expect(tiles(fixture.nativeElement)).toContain('privacy');
    });

    it('offers Account too where the player has a cloud account', async () => {
      TestBed.configureTestingModule({
        providers: [{ provide: GameAccount, useValue: new FakeGameAccount() }],
      });
      const { fixture } = await render();

      expect(tiles(fixture.nativeElement).at(-1)).toBe('account');
    });

    it('asks for the page of the tile picked', async () => {
      const { fixture } = await render();
      const opened: SettingsPage[] = [];
      fixture.componentInstance.openPage.subscribe((page) => opened.push(page));

      fixture.nativeElement
        .querySelector('button.tile[data-page="sound"]')
        .click();

      expect(opened).toEqual(['sound']);
    });

    it('names the way back as told', async () => {
      const { fixture, text } = await render();

      fixture.componentRef.setInput('backLabel', 'Pause menu');
      await fixture.whenStable();

      expect(text()).toContain('Pause menu');
    });

    it('speaks German', async () => {
      const { fixture, text } = await render();
      TestBed.inject(I18nService).setLanguage('de');
      await fixture.whenStable();

      expect(text()).toContain('Einstellungen');
      expect(text()).toContain('Darstellung');
      expect(text()).toContain('Ton, Musik, Effekte, Vibration');
    });
  });

  describe('a page', () => {
    it('takes the focus to the way back, and gives it to its tile on the way back', async () => {
      const { fixture } = await render();
      const element: HTMLElement = fixture.nativeElement;
      const tile = element.querySelector<HTMLElement>(
        'button.tile[data-page="sound"]'
      );
      tile?.focus();

      fixture.componentRef.setInput('page', 'sound');
      await fixture.whenStable();
      expect(document.activeElement).toBe(element.querySelector('.back'));

      fixture.componentRef.setInput('page', null);
      await fixture.whenStable();
      expect(document.activeElement).toBe(
        element.querySelector('button.tile[data-page="sound"]')
      );
    });

    it('starts at its top', async () => {
      const { fixture } = await render();
      const element: HTMLElement = fixture.nativeElement;
      element.scrollTop = 120;

      fixture.componentRef.setInput('page', 'display');
      await fixture.whenStable();

      expect(element.scrollTop).toBe(0);
    });

    it('is titled by its name, with the way back as told', async () => {
      const { fixture } = await render('sound');
      fixture.componentRef.setInput('backLabel', 'Settings');
      await fixture.whenStable();
      const element: HTMLElement = fixture.nativeElement;

      expect(element.querySelector('.screen-title')?.textContent).toBe('Sound');
      expect(element.querySelector('.back')?.textContent).toContain('Settings');
      expect(element.querySelector('button.tile')).toBeNull();
    });
  });

  describe('Display', () => {
    it('speaks English in the test browser', async () => {
      const { text } = await render('display');

      expect(text()).toContain('Display');
      expect(text()).toContain('Arena');
      expect(text()).toContain('Simulation resolution');
      expect(text()).toContain('1,280 × 720 cells');
      expect(text()).toContain('Vaporize effect');
    });

    it('speaks German', async () => {
      const { fixture, text } = await render('display');
      TestBed.inject(I18nService).setLanguage('de');
      await fixture.whenStable();

      expect(text()).toContain('Darstellung');
      expect(text()).toContain('Simulationsauflösung');
      expect(text()).toContain('1.280 × 720 Zellen');
      expect(text()).toContain('Verdampfen');
      expect(text()).toContain('Dauer des Verdampfens');
    });
  });

  describe('Language', () => {
    it('picks Automatic, switches to German and back, and remembers the choice', async () => {
      const { fixture, text, toggle } = await render('language');
      expect(await (await toggle('Automatic')).isChecked()).toBe(true);

      await (await toggle('Deutsch')).check();
      await fixture.whenStable();

      expect(TestBed.inject(I18nService).language()).toBe('de');
      expect(text()).toContain('Sprache');
      expect(text()).toContain('Menü');
      expect(
        JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}')
      ).toMatchObject({ language: 'de' });

      await (await toggle('Automatisch', '.language-picker')).check();
      await fixture.whenStable();

      expect(TestBed.inject(GameSettingsService).value('language')).toBeNull();
      expect(text()).toContain('Language');
    });
  });

  it('lets the device pick the simulation, Auto following the self-test', async () => {
    const { fixture, text, toggle } = await render('screen');
    const override = TestBed.inject(SimulationOverrideService);
    expect(await (await toggle('Auto')).isChecked()).toBe(true);

    await (await toggle('CPU')).check();
    await fixture.whenStable();
    expect(override.override()).toBe('cpu');
    expect(text()).toContain('Matches run on the CPU.');
    expect(text()).toContain('Chosen for this device');

    await (await toggle('GPU')).check();
    await fixture.whenStable();
    expect(override.override()).toBe('gpu-int');
    expect(text()).toContain('Matches run on the GPU');

    await (await toggle('Auto')).check();
    await fixture.whenStable();
    expect(override.override()).toBeNull();
    expect(text()).not.toContain('Chosen for this device');
  });

  it("shows the simulation check while the owner's toggle has the deterministic simulation on", async () => {
    const check = (element: HTMLElement) =>
      element.querySelector('[data-testid="simulation-check"]');
    expect(
      check((await render('screen')).fixture.nativeElement)
    ).not.toBeNull();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideGameToggles({ deterministicSimulation: 'off' })],
    });
    expect(check((await render('screen')).fixture.nativeElement)).toBeNull();
  });

  describe('Matches', () => {
    it('records and keeps matches by default', async () => {
      const { text, slideToggle } = await render('matches');

      expect(text()).toContain('Matches');
      const record = await slideToggle('Record matches against the computer');
      const save = await slideToggle('Save my matches');
      expect(await record.isChecked()).toBe(true);
      expect(await save.isChecked()).toBe(true);
      expect(await save.isDisabled()).toBe(false);
      expect(text()).toContain('Online matches are always kept.');
      expect(text()).not.toMatch(/ranked/i);
    });

    it('switches both, stores them, and keeps nothing to save while nothing is recorded', async () => {
      const { slideToggle } = await render('matches');
      const settings = TestBed.inject(GameSettingsService);
      const save = await slideToggle('Save my matches');

      await save.toggle();
      expect(settings.value('saveMatches')).toBe(false);

      await (await slideToggle('Record matches against the computer')).toggle();
      expect(settings.value('recordLocal')).toBe(false);
      expect(await save.isDisabled()).toBe(true);
      expect(
        JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}')
      ).toMatchObject({ recordLocal: false, saveMatches: false });
    });

    it('speaks German', async () => {
      const { fixture, text, slideToggle } = await render('matches');
      TestBed.inject(I18nService).setLanguage('de');
      await fixture.whenStable();

      expect(
        await (
          await slideToggle('Matches gegen den Computer aufzeichnen')
        ).isChecked()
      ).toBe(true);
      expect(
        await (await slideToggle('Meine Matches speichern')).isChecked()
      ).toBe(true);
      expect(text()).toContain('Online-Matches werden immer aufbewahrt.');
    });
  });

  describe('who is winning at the fronts', () => {
    it('shows the surging fight by default, and stores another look', async () => {
      const { toggle } = await render('display');
      expect(
        await (await toggle('Surging fight', '.front-look')).isChecked()
      ).toBe(true);

      await (await toggle('Sharp chevrons', '.front-look')).check();

      expect(TestBed.inject(GameSettingsService).value('frontLook')).toBe(
        'sharp'
      );
      expect(
        JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}')
      ).toMatchObject({ frontLook: 'sharp' });
    });

    it('shows the stored look, in German too', async () => {
      localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({ frontLook: 'chevrons' })
      );
      const { fixture, text, toggle } = await render('display');
      TestBed.inject(I18nService).setLanguage('de');
      await fixture.whenStable();

      expect(text()).toContain('Wer an den Fronten gewinnt');
      expect(
        await (await toggle('Nur Pfeile', '.front-look')).isChecked()
      ).toBe(true);
    });
  });

  describe('the intro film', () => {
    const LABEL = 'Open the game with its intro film';

    function onTheGamesSite(): void {
      TestBed.configureTestingModule({
        providers: [{ provide: GAME_SUPPORT, useValue: GAME_SUPPORT_OPTIONS }],
      });
    }

    it('is on by default, and can be switched off for good', async () => {
      onTheGamesSite();
      const { slideToggle } = await render('display');
      const intro = await slideToggle(LABEL);
      expect(await intro.isChecked()).toBe(true);

      await intro.toggle();

      expect(TestBed.inject(GameSettingsService).value('introFilm')).toBe(
        false
      );
      expect(
        JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}')
      ).toMatchObject({ introFilm: false });
    });

    it('shows as stored', async () => {
      localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({ introFilm: false })
      );
      onTheGamesSite();
      const { slideToggle } = await render('display');

      expect(await (await slideToggle(LABEL)).isChecked()).toBe(false);
    });

    it('speaks German', async () => {
      onTheGamesSite();
      const { fixture, slideToggle } = await render('display');
      TestBed.inject(I18nService).setLanguage('de');
      await fixture.whenStable();

      expect(
        await (
          await slideToggle('Das Spiel mit dem Intro-Film eröffnen')
        ).isChecked()
      ).toBe(true);
    });

    it('is left out inside the showcase, where no film opens the game', async () => {
      const { text } = await render('display');

      expect(text()).not.toContain(LABEL);
    });
  });

  describe('Account', () => {
    let account: FakeGameAccount;

    beforeEach(() => {
      account = new FakeGameAccount();
      account.profile.set({ guest: false, name: 'Ada' });
      TestBed.configureTestingModule({
        providers: [{ provide: GameAccount, useValue: account }],
      });
    });

    const button = (element: HTMLElement, selector: string) =>
      element.querySelector<HTMLButtonElement>(selector);

    it('asks once more before deleting, and deletes nothing on Cancel', async () => {
      const deletion = jest.spyOn(account, 'deleteAccount');
      const { fixture, text } = await render('account');
      expect(text()).toContain('Danger zone');

      button(fixture.nativeElement, 'button.delete')?.click();
      await fixture.whenStable();
      expect(text()).toContain('Delete your account for good?');

      [...fixture.nativeElement.querySelectorAll('button')]
        .find((candidate: HTMLButtonElement) =>
          candidate.textContent?.includes('Cancel')
        )
        .click();
      await fixture.whenStable();

      expect(deletion).not.toHaveBeenCalled();
      expect(button(fixture.nativeElement, 'button.delete')).not.toBeNull();
    });

    it.each([
      ['deleted', 'Your account is deleted.'],
      ['cancelled', 'Nothing was deleted.'],
      ['wrong-account', 'pick the Google account you are signed in with'],
      ['sign-in-again', 'Have it deleted by email instead, giving your name'],
      ['failed', 'could not be deleted'],
    ] as const)('deletes for good and tells when %s', async (how, said) => {
      const deletion = jest
        .spyOn(account, 'deleteAccount')
        .mockResolvedValue(how);
      const { fixture, text } = await render('account');

      button(fixture.nativeElement, 'button.delete')?.click();
      await fixture.whenStable();
      button(fixture.nativeElement, 'button.delete-for-good')?.click();
      await fixture.whenStable();

      expect(deletion).toHaveBeenCalledTimes(1);
      expect(text()).toContain(said);
    });

    it('takes the focus to the answer that deletes, and tells nothing old on a new visit', async () => {
      jest.spyOn(account, 'deleteAccount').mockResolvedValue('failed');
      const first = await render('account');
      button(first.fixture.nativeElement, 'button.delete')?.click();
      await first.fixture.whenStable();
      expect(document.activeElement?.classList).toContain('delete-for-good');
      button(first.fixture.nativeElement, 'button.delete-for-good')?.click();
      await first.fixture.whenStable();
      expect(first.text()).toContain('could not be deleted');

      const again = await render('account');

      expect(again.text()).not.toContain('could not be deleted');
    });

    it('drops the confirmation when another player signs in', async () => {
      const { fixture } = await render('account');
      button(fixture.nativeElement, 'button.delete')?.click();
      await fixture.whenStable();
      expect(
        button(fixture.nativeElement, 'button.delete-for-good')
      ).not.toBeNull();

      account.profile.set({ guest: false, name: 'Bea' });
      await fixture.whenStable();

      expect(
        button(fixture.nativeElement, 'button.delete-for-good')
      ).toBeNull();
      expect(button(fixture.nativeElement, 'button.delete')).not.toBeNull();
    });

    it('deletes nothing when the player changed just before the second click', async () => {
      const deletion = jest.spyOn(account, 'deleteAccount');
      const { fixture } = await render('account');
      button(fixture.nativeElement, 'button.delete')?.click();
      await fixture.whenStable();

      // Another player signs in; the page has not rendered again yet.
      account.profile.set({ guest: false, name: 'Bea' });
      button(fixture.nativeElement, 'button.delete-for-good')?.click();
      await fixture.whenStable();

      expect(deletion).not.toHaveBeenCalled();
      expect(fixture.nativeElement.textContent).toContain(
        'Nothing was deleted.'
      );
    });

    it('sends a guest whose sign-in is too old to the Google sign-in, which only a guest has', async () => {
      account.profile.set({ guest: true, name: null });
      jest.spyOn(account, 'deleteAccount').mockResolvedValue('sign-in-again');
      const { fixture, text } = await render('account');

      button(fixture.nativeElement, 'button.delete')?.click();
      await fixture.whenStable();
      button(fixture.nativeElement, 'button.delete-for-good')?.click();
      await fixture.whenStable();

      expect(text()).toContain(
        'with a Google account that has never played here'
      );
      expect(text()).not.toContain('Have it deleted by email instead');
    });

    it('links the deletion page for the email way', async () => {
      jest.spyOn(account, 'deleteAccount').mockResolvedValue('sign-in-again');
      const { fixture } = await render('account');

      button(fixture.nativeElement, 'button.delete')?.click();
      await fixture.whenStable();
      button(fixture.nativeElement, 'button.delete-for-good')?.click();
      await fixture.whenStable();

      const link = fixture.nativeElement.querySelector('.outcome a');
      expect(link?.getAttribute('href')).toBe(
        'https://bacteria-wars.wolsok.de/delete-account'
      );
      expect(link?.textContent).toContain('How to delete your account');
    });

    it('tells a guest that their account deletes itself too', async () => {
      account.profile.set({ guest: true, name: null });
      const { text } = await render('account');

      expect(text()).toContain('after 90 days without a visit');
    });

    it('speaks German', async () => {
      const { fixture, text } = await render('account');
      TestBed.inject(I18nService).setLanguage('de');
      await fixture.whenStable();

      expect(text()).toContain('Gefahrenzone');
      expect(text()).toContain('Konto löschen');
    });
  });

  describe("the owner's GL diagnostic", () => {
    const LABEL = 'GL diagnostic';

    function playingAs(owner: boolean): void {
      const account = new FakeGameAccount('guest');
      account.owner.set(owner);
      TestBed.configureTestingModule({
        providers: [{ provide: GameAccount, useValue: account }],
      });
    }

    it('is not offered to anyone but the owner', async () => {
      playingAs(false);
      const { text } = await render('screen');

      expect(text()).not.toContain(LABEL);
    });

    it('turns the diagnostic on for the owner', async () => {
      playingAs(true);
      const { slideToggle } = await render('screen');

      await (await slideToggle(LABEL)).toggle();

      expect(TestBed.inject(GameSettingsService).value('glDebug')).toBe(true);
      expect(TestBed.inject(GlDebugService).on()).toBe(true);
    });
  });
});
