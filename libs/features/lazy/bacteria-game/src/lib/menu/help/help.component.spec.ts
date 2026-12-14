import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BossFilm } from '../../films/boss-film';
import { FilmScreen } from '../../films/film-screen';
import { VictoryFilm } from '../../films/victory-film';
import { WeaponFilm } from '../../films/weapon-film';
import { GameAds } from '../../support/ads/game-ads.service';
import { GAME_SUPPORT } from '../../support/game-support';
import { GameSupport } from '../../support/game-support.service';
import { I18nService } from '../../i18n/i18n.service';
import {
  ADSENSE_ADS,
  GAME_SUPPORT_OPTIONS,
} from '../../../testing/game-support-options';
import { PRIVACY_POLICY_URL } from '@wolsok/feat-shared-bacteria-engine/site';
import { rebind } from '../../controls/control-bindings';
import { ControlBindings } from '../../controls/control-bindings.service';
import { GameSettingsService } from '../../settings.service';
import { HelpComponent } from './help.component';

describe('HelpComponent', () => {
  // The stage's own, which the list of films takes.
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [FilmScreen, VictoryFilm, WeaponFilm, BossFilm],
    })
  );

  /**
   * The game has read its settings, as it does when it opens - before a
   * language or a key is picked, which reading them later would undo.
   */
  function openGame(): void {
    TestBed.inject(GameSettingsService);
  }

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(HelpComponent);
    fixture.componentRef.setInput('colorNames', ['Orange', 'Blue']);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('offers the game’s films to watch again, played on the stage’s screen', async () => {
    const screen = TestBed.inject(FilmScreen);
    screen.attach();
    const section = render().querySelector('.films');
    // The list is a chunk of its own, loaded as the screen opens.
    await TestBed.inject(ApplicationRef).whenStable();

    expect(section?.querySelector('h3')?.textContent?.trim()).toBe('Films');
    const tutorial = Array.from(section?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent?.includes('Move and eat')
    );
    tutorial?.click();

    expect(screen.showing()?.id).toBe('tutorial');
  });

  it('explains evolution: the DNA, the genes, the weapons and where they count', () => {
    const section = render().querySelector('.evolution');

    expect(section?.querySelector('h3')?.textContent?.trim()).toBe('Evolution');
    expect(section?.textContent).toContain('Every 50 XP you earn');
    expect(section?.textContent).toContain('second button next to the boost');
    expect(section?.textContent).toContain('daily level, endless runs');
  });

  function seatLines(host: HTMLElement): string[] {
    return Array.from(host.querySelectorAll('.seat-keys')).map(
      (line) => line.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    );
  }

  it("names each seat's keys in force", () => {
    expect(seatLines(render())).toEqual([
      'Orange steers with W A S D, boosts with Space and fires with E.',
      'Blue steers with arrow keys, boosts with Enter and fires with Right Shift.',
    ]);
  });

  it('shows a rebound key, in English and German', () => {
    openGame();
    const bindings = TestBed.inject(ControlBindings);
    const result = rebind(
      bindings.table(),
      { seat: 'right', action: 'weapon' },
      'Mouse2'
    );
    bindings.set(result.ok ? result.table : bindings.table());

    expect(seatLines(render())[1]).toBe(
      'Blue steers with arrow keys, boosts with Enter and fires with Right mouse button.'
    );

    TestBed.inject(I18nService).setLanguage('de');
    expect(seatLines(render())[1]).toBe(
      'Blau steuert mit Pfeiltasten, boostet mit Eingabe und feuert mit Rechte Maustaste.'
    );
  });

  it('links to the privacy policy in a tab of its own', () => {
    const host = render();

    const link = host.querySelector<HTMLAnchorElement>(
      `a[href="${PRIVACY_POLICY_URL}"]`
    );

    expect(link?.textContent?.trim()).toBe('privacy policy');
    expect(link?.target).toBe('_blank');
  });

  it('explains the keys and the ground in German, the colours named in it', () => {
    openGame();
    TestBed.inject(I18nService).setLanguage('de');
    const fixture = TestBed.createComponent(HelpComponent);
    fixture.componentRef.setInput('colorNames', ['Orange', 'Blue']);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(text).toContain('Spielanleitung');
    expect(text).toContain('Bakterien teilen sich doppelt so schnell.');
    expect(text.replace(/\s+/g, ' ')).toContain(
      'Blau steuert mit Pfeiltasten, boostet mit Eingabe und feuert mit Umschalt rechts.'
    );
    expect(text).toContain(
      'Eine Waffe trägt nur, wer gegen den Computer spielt.'
    );
    expect(text).toContain('Datenschutzerklärung');
  });

  it('asks for no support and has no ad settings where the game has neither', () => {
    const host = render();

    expect(host.textContent).not.toContain('Support the game');
    expect(host.textContent).not.toContain('Ad privacy settings');
  });

  it('asks for support and opens the ad consent again where the game has both', () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: GAME_SUPPORT,
          useValue: {
            ...GAME_SUPPORT_OPTIONS,
            ads: ADSENSE_ADS,
          },
        },
      ],
    });
    jest
      .spyOn(TestBed.inject(GameSupport), 'url')
      .mockReturnValue('https://buymeacoffee.com/wolfsoko');
    const ads = TestBed.inject(GameAds);
    jest.spyOn(ads, 'consentAnswered').mockReturnValue(true);
    const reopen = jest
      .spyOn(ads, 'openConsentSettings')
      .mockImplementation(() => undefined);

    const host = render();
    const settings = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Ad privacy settings')
    );
    settings?.click();

    expect(host.textContent).toContain('Support the game');
    expect(
      host.querySelector('a[href="https://buymeacoffee.com/wolfsoko"]')
    ).not.toBeNull();
    expect(reopen).toHaveBeenCalled();
  });
});
