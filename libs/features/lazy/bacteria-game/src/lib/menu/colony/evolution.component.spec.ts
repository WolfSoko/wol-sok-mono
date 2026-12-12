import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { stubAnimations } from '../../../testing/animation-stubs';
import {
  EVOLUTION_STORAGE_KEY,
  EvolutionService,
} from '../../evolution.service';
import { FilmScreen } from '../../films/film-screen';
import { WeaponFilm } from '../../films/weapon-film';
import { GameHapticsService } from '../../haptics.service';
import { I18nService } from '../../i18n/i18n.service';
import { DE, EN } from '../../i18n/texts/dictionaries';
import { PROGRESS_STORAGE_KEY } from '../../progress.service';
import { GameSoundService } from '../../sound/game-sound.service';
import { GENES, WEAPONS } from '@wolsok/feat-shared-bacteria-engine';
import { lookUp } from '@wolsok/utils-i18n';
import { colonyLook, ColonyPreviewComponent } from './colony-preview.component';
import { EvolutionComponent } from './evolution.component';
import { geneKeys, weaponKeys } from '../../colony-colors/evolution-look';

describe('EvolutionComponent', () => {
  let fixture: ComponentFixture<EvolutionComponent>;
  let host: HTMLElement;

  /** Opens the screen with the DNA `xp` XP has earned, holding `stored`. */
  async function open(xp: number, stored: unknown = null): Promise<void> {
    localStorage.setItem(
      PROGRESS_STORAGE_KEY,
      JSON.stringify({ totals: { matchXp: xp } })
    );
    if (stored !== null) {
      localStorage.setItem(EVOLUTION_STORAGE_KEY, JSON.stringify(stored));
    }
    fixture = TestBed.createComponent(EvolutionComponent);
    await fixture.whenStable();
    host = fixture.nativeElement;
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    // The stage's own: the film of a bought weapon plays on its screen.
    TestBed.configureTestingModule({ providers: [FilmScreen, WeaponFilm] });
    localStorage.clear();
    // The test DOM has no 2D canvas: the preview draws nothing.
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => jest.restoreAllMocks());

  function card(selector: string, name: string): HTMLElement {
    const found = Array.from(host.querySelectorAll<HTMLElement>(selector)).find(
      (element) => element.textContent?.includes(name)
    );
    if (found === undefined) {
      throw new Error(`no card "${name}"`);
    }
    return found;
  }

  function gene(name: string): HTMLElement {
    return card('.gene', name);
  }

  function weapon(name: string): HTMLElement {
    return card('.weapon', name);
  }

  function counter(): string {
    return host.querySelector('.dna-count')?.textContent?.trim() ?? '';
  }

  function pipsOn(element: HTMLElement): number {
    return element.querySelectorAll('.pip.on').length;
  }

  async function click(button: HTMLButtonElement | null): Promise<void> {
    button?.click();
    await fixture.whenStable();
  }

  it('shows the DNA, every gene and every weapon with its price', async () => {
    await open(1000);

    expect(counter()).toBe('20');
    expect(host.querySelector('.dna')?.classList).toContain('ready');
    expect(host.querySelectorAll('.gene')).toHaveLength(GENES.length);
    expect(host.querySelectorAll('.weapon')).toHaveLength(WEAPONS.length);
    expect(gene('Mitosis Engine').textContent).toContain('Not bred yet');
    expect(gene('Mitosis Engine').textContent).toContain('Next: +6 % division');
    expect(
      gene('Mitosis Engine').querySelector('.buy')?.getAttribute('aria-label')
    ).toBe('Evolve Mitosis Engine to level 1 for 2 DNA');
    expect(weapon('Cryo Pulse').textContent).toContain('20 s recharge');
    expect(weapon('Phage Strike').textContent).toContain('Instant');
  });

  it('breeds a gene: the DNA drops, a pip fills, the moment plays', async () => {
    await open(1000);
    const evolve = jest.spyOn(TestBed.inject(GameSoundService), 'evolve');
    const buzz = jest.spyOn(TestBed.inject(GameHapticsService), 'evolve');
    const toxins = () => gene('Venom Glands');

    await click(toxins().querySelector<HTMLButtonElement>('.buy'));
    await click(toxins().querySelector<HTMLButtonElement>('.buy'));

    expect(counter()).toBe(String(20 - 2 - 3));
    expect(pipsOn(toxins())).toBe(2);
    expect(toxins().textContent).toContain('+10 % bite');
    expect(toxins().textContent).toContain('Next: +15 % bite');
    expect(evolve).toHaveBeenLastCalledWith(2, false);
    expect(buzz).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Venom Glands evolved to level 2.'
    );
    expect(TestBed.inject(EvolutionService).level('toxins')).toBe(2);
  });

  it('buys one level for a double click, while the strands fly', async () => {
    await open(1000);
    const buy = gene('Venom Glands').querySelector<HTMLButtonElement>('.buy');

    buy?.click();
    buy?.click();
    await fixture.whenStable();

    expect(TestBed.inject(EvolutionService).level('toxins')).toBe(1);
    expect(counter()).toBe(String(20 - 2));
    // Once they landed, the next click buys again.
    await click(gene('Venom Glands').querySelector<HTMLButtonElement>('.buy'));
    expect(TestBed.inject(EvolutionService).level('toxins')).toBe(2);
  });

  it('crowns a gene bred to the top in gold', async () => {
    await open(2000, { genes: { membrane: 4 } });
    const evolve = jest.spyOn(TestBed.inject(GameSoundService), 'evolve');

    await click(gene('Iron Membrane').querySelector<HTMLButtonElement>('.buy'));

    const membrane = gene('Iron Membrane');
    expect(membrane.classList).toContain('maxed');
    expect(membrane.querySelector('.buy')).toBeNull();
    expect(membrane.textContent).toContain('Fully evolved');
    expect(membrane.textContent).toContain('−25 % damage taken');
    expect(evolve).toHaveBeenCalledWith(5, true);
  });

  it('keeps the buttons down for what the DNA does not pay for', async () => {
    await open(100);

    expect(counter()).toBe('2');
    expect(
      gene('Turbo Flagella').querySelector<HTMLButtonElement>('.buy')?.disabled
    ).toBe(false);
    expect(
      weapon('Toxin Bomb').querySelector<HTMLButtonElement>('.buy')?.disabled
    ).toBe(true);

    await click(
      gene('Turbo Flagella').querySelector<HTMLButtonElement>('.buy')
    );

    expect(counter()).toBe('0');
    expect(host.querySelector('.dna')?.classList).not.toContain('ready');
    expect(
      host.querySelectorAll<HTMLButtonElement>('.buy:not([disabled])')
    ).toHaveLength(0);
  });

  it('buys a weapon, carries it, switches to another and puts it away', async () => {
    await open(2000);
    const equip = jest.spyOn(TestBed.inject(GameSoundService), 'equip');
    const evolution = TestBed.inject(EvolutionService);

    await click(weapon('Toxin Bomb').querySelector<HTMLButtonElement>('.buy'));
    await click(weapon('Cryo Pulse').querySelector<HTMLButtonElement>('.buy'));

    expect(evolution.equipped()).toBe('toxin-bomb');
    expect(weapon('Toxin Bomb').classList).toContain('equipped');
    expect(host.querySelector('.carried')?.textContent).toContain('Toxin Bomb');
    expect(counter()).toBe(String(40 - 6 - 10));

    const cryo = () =>
      weapon('Cryo Pulse').querySelector<HTMLButtonElement>('.equip');
    expect(cryo()?.getAttribute('aria-pressed')).toBe('false');
    await click(cryo());
    expect(evolution.equipped()).toBe('cryo-pulse');
    expect(cryo()?.getAttribute('aria-pressed')).toBe('true');
    expect(cryo()?.textContent).toContain('Equipped');

    await click(cryo());
    expect(evolution.equipped()).toBeNull();
    expect(host.querySelector('.carried')).toBeNull();
    expect(equip.mock.calls).toEqual([[true], [false]]);
  });

  it('stills the colony’s preview while a film covers the screen', async () => {
    await open(100);
    const preview = fixture.debugElement.query(
      By.directive(ColonyPreviewComponent)
    ).componentInstance as ColonyPreviewComponent;
    const screen = TestBed.inject(FilmScreen);
    screen.attach();
    expect(preview.covered()).toBe(false);

    void screen.play('phage');
    await fixture.whenStable();

    expect(preview.covered()).toBe(true);

    screen.close();
    await fixture.whenStable();

    expect(preview.covered()).toBe(false);
  });

  describe('the film of a bought weapon', () => {
    /** Watches what the screen tells the weapon's film, without playing it. */
    function watchFilm(): jest.SpyInstance {
      return jest
        .spyOn(TestBed.inject(WeaponFilm), 'bought')
        .mockResolvedValue();
    }

    it('is told once the weapon is bought and its moment has played', async () => {
      await open(2000);
      const evolution = TestBed.inject(EvolutionService);
      const owned: boolean[] = [];
      const film = watchFilm().mockImplementation(async () => {
        owned.push(evolution.owns('phage-strike'));
      });
      const chime = jest.spyOn(TestBed.inject(GameSoundService), 'evolve');
      const buzz = jest.spyOn(TestBed.inject(GameHapticsService), 'evolve');

      await click(
        weapon('Phage Strike').querySelector<HTMLButtonElement>('.buy')
      );

      expect(film).toHaveBeenCalledTimes(1);
      expect(film.mock.calls[0][0]).toBe('phage-strike');
      // Never before the purchase went through, nor instead of its moment.
      expect(owned).toEqual([true]);
      expect(chime).toHaveBeenCalledTimes(1);
      expect(buzz).toHaveBeenCalledTimes(1);
      expect(weapon('Phage Strike').classList).toContain('owned');
      expect(counter()).toBe(String(40 - 14));
    });

    /** The screen plays the purchase's moment itself and waits for it. */
    describe('on a page that animates', () => {
      let animations: ReturnType<typeof stubAnimations>;

      beforeEach(() => (animations = stubAnimations()));
      afterEach(() => animations.restore());

      /** Buys the phage strike; its strands fly. */
      async function buy(): Promise<jest.SpyInstance> {
        await open(2000);
        const film = watchFilm();
        await click(
          weapon('Phage Strike').querySelector<HTMLButtonElement>('.buy')
        );
        return film;
      }

      it('is told only once the light of the landing has faded, not into it', async () => {
        const film = await buy();
        const buzz = jest.spyOn(TestBed.inject(GameHapticsService), 'evolve');
        expect(film).not.toHaveBeenCalled();

        // The strands land: the burst, the glow, the flash and shake.
        await animations.finish();

        expect(buzz).toHaveBeenCalledTimes(1);
        expect(animations.running()).toBeGreaterThan(0);
        expect(film).not.toHaveBeenCalled();

        await animations.finish();

        expect(film).toHaveBeenCalledTimes(1);
        expect(film).toHaveBeenCalledWith('phage-strike');
      });

      it('is not told once the screen has closed meanwhile: the film follows the player nowhere else', async () => {
        const film = await buy();
        await animations.finish();

        fixture.destroy();
        await animations.finish();

        expect(film).not.toHaveBeenCalled();
      });
    });

    it('is told of every weapon bought, and decides itself which has a film', async () => {
      await open(2000);
      const film = watchFilm();

      await click(
        weapon('Toxin Bomb').querySelector<HTMLButtonElement>('.buy')
      );

      expect(film.mock.calls.map(([id]) => id)).toEqual(['toxin-bomb']);
    });

    it('is told of no purchase the DNA did not pay for', async () => {
      await open(100);
      const film = watchFilm();
      const buy =
        weapon('Phage Strike').querySelector<HTMLButtonElement>('.buy');
      expect(buy?.disabled).toBe(true);

      // Whatever gets past the button: the service refuses.
      await fixture.componentInstance['buyWeapon']('phage-strike');

      expect(film).not.toHaveBeenCalled();
      expect(TestBed.inject(EvolutionService).owns('phage-strike')).toBe(false);
    });

    it('is told of no gene and no reset', async () => {
      await open(2000, { weapons: ['toxin-bomb'] });
      const film = watchFilm();

      await click(gene('Mitosis').querySelector<HTMLButtonElement>('.buy'));
      fixture.componentInstance['reset']();

      expect(film).not.toHaveBeenCalled();
    });

    it('plays on the stage’s screen once the purchase’s moment is over', async () => {
      await open(2000);
      const screen = TestBed.inject(FilmScreen);
      screen.attach();

      await click(
        weapon('Phage Strike').querySelector<HTMLButtonElement>('.buy')
      );

      expect(screen.showing()?.id).toBe('phage');
    });
  });

  it('resets everything for free, once confirmed', async () => {
    await open(1000, {
      genes: { mitosis: 2 },
      weapons: ['toxin-bomb'],
      equipped: 'toxin-bomb',
    });
    expect(counter()).toBe(String(20 - 5 - 6));
    const reset = () =>
      Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(
        (button) => button.textContent?.includes('Reset all')
      ) ?? null;

    await click(reset());
    expect(host.querySelector('.confirm')?.textContent).toContain(
      'Start from scratch?'
    );
    await click(
      Array.from(
        host.querySelectorAll<HTMLButtonElement>('.confirm button')
      ).find((button) => button.textContent?.includes('Keep it')) ?? null
    );
    expect(counter()).toBe('9');

    await click(reset());
    await click(host.querySelector<HTMLButtonElement>('.confirm-reset'));

    expect(counter()).toBe('20');
    expect(pipsOn(gene('Mitosis Engine'))).toBe(0);
    expect(reset()?.disabled).toBe(true);
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Everything reset - 11 DNA back.'
    );
  });

  it('speaks German', async () => {
    await open(1000);
    TestBed.inject(I18nService).setLanguage('de');
    await fixture.whenStable();

    expect(host.textContent).toContain('Teilungsturbo');
    expect(gene('Eisenmembran').textContent).toContain('Nächste: −5 % Schaden');
    expect(weapon('Phagen-Schlag').textContent).toContain('Sofort');
  });
});

describe('the evolution texts', () => {
  it('names and describes every gene and weapon in both languages', () => {
    for (const dictionary of [EN, DE]) {
      for (const { id } of GENES) {
        for (const key of Object.values(geneKeys(id))) {
          expect(lookUp(dictionary, key)).toEqual(expect.any(String));
        }
      }
      for (const { id } of WEAPONS) {
        for (const key of Object.values(weaponKeys(id))) {
          expect(lookUp(dictionary, key)).toEqual(expect.any(String));
        }
      }
    }
  });
});

describe('colonyLook', () => {
  it('shows a plain colony plainly', () => {
    expect(colonyLook({ genes: {}, weapon: null })).toMatchObject({
      cells: 20,
      spikes: 0,
      membrane: 0,
      tail: 0,
      pulse: 0,
      aura: null,
    });
  });

  it('shows every gene and the weapon carried', () => {
    const plain = colonyLook({ genes: {}, weapon: null });
    const look = colonyLook({
      genes: { mitosis: 5, toxins: 3, membrane: 1, flagella: 5, metabolism: 2 },
      weapon: 'cryo-pulse',
    });

    expect(look.cells).toBeGreaterThan(plain.cells);
    expect(look.spikes).toBeGreaterThan(0);
    expect(look.glow).toBeGreaterThan(0);
    expect(look.membrane).toBeGreaterThan(0);
    expect(look.tail).toBeGreaterThan(0);
    expect(look.speed).toBeGreaterThan(plain.speed);
    expect(look.pulse).toBeGreaterThan(0);
    expect(look.aura).toEqual([120, 215, 255]);
  });
});
