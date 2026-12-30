import { TestBed } from '@angular/core/testing';
import {
  GameSettingsService,
  SETTINGS_STORAGE_KEY,
} from '../../settings.service';
import { DEFAULT_CONTROL_BINDINGS } from '../../controls/control-bindings';
import { ControlBindings } from '../../controls/control-bindings.service';
import { ControlsSettingsComponent } from './controls-settings.component';

describe('ControlsSettingsComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  async function render() {
    const fixture = TestBed.createComponent(ControlsSettingsComponent);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const binding = (id: string) =>
      element.querySelector<HTMLButtonElement>(
        `[data-binding="${id}"]`
      ) as HTMLButtonElement;
    return {
      fixture,
      binding,
      reset: () =>
        element.querySelector<HTMLButtonElement>('.reset') as HTMLButtonElement,
      status: () =>
        element.querySelector('.controls-status')?.textContent ?? '',
      text: () => element.textContent?.replace(/\s+/g, ' ') ?? '',
      /** Activates a binding and presses a key on it. */
      press: async (id: string, key: string, code: string) => {
        binding(id).click();
        await fixture.whenStable();
        const event = new KeyboardEvent('keydown', {
          key,
          code,
          bubbles: true,
          cancelable: true,
        });
        binding(id).dispatchEvent(event);
        await fixture.whenStable();
        return event;
      },
    };
  }

  function stored(): Record<string, unknown> {
    return JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}');
  }

  it("shows each seat's six bindings", async () => {
    const { binding, text } = await render();

    expect(text()).toContain('Left player');
    expect(text()).toContain('Right player');
    expect(binding('left-up').textContent?.trim()).toBe('W');
    expect(binding('left-boost').textContent?.trim()).toBe('Space');
    expect(binding('right-left').textContent?.trim()).toBe('←');
    expect(binding('right-weapon').textContent?.trim()).toBe('Right Shift');
    expect(binding('right-weapon').getAttribute('aria-label')).toBe(
      'Weapon of Right player: Right Shift. Change'
    );
  });

  it('listens for a key once a binding is picked, and binds it', async () => {
    const { binding, press, status } = await render();

    const event = await press('left-weapon', 'q', 'KeyQ');

    expect(event.defaultPrevented).toBe(true);
    expect(binding('left-weapon').textContent?.trim()).toBe('Q');
    expect(TestBed.inject(ControlBindings).table().left.weapon).toBe('KeyQ');
    expect(stored()['controls']).toMatchObject({ left: { weapon: 'KeyQ' } });
    expect(status()).toBe('Q: Weapon of Left player.');
  });

  it('says "Press a key" while it listens, and Escape cancels', async () => {
    const { fixture, binding } = await render();
    binding('left-up').click();
    await fixture.whenStable();

    expect(binding('left-up').textContent?.trim()).toBe('Press a key…');
    expect(binding('left-up').getAttribute('aria-pressed')).toBe('true');

    binding('left-up').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape' })
    );
    await fixture.whenStable();

    expect(binding('left-up').textContent?.trim()).toBe('W');
    expect(TestBed.inject(GameSettingsService).value('controls')).toEqual(
      DEFAULT_CONTROL_BINDINGS
    );
  });

  it('swaps with the action that held the key and says so', async () => {
    const { binding, press, status } = await render();

    await press('left-weapon', 'Shift', 'ShiftRight');

    expect(binding('left-weapon').textContent?.trim()).toBe('Right Shift');
    expect(binding('right-weapon').textContent?.trim()).toBe('E');
    expect(status()).toBe(
      'Right Shift: Weapon of Left player. Weapon of Right player took E.'
    );
  });

  it('refuses the keys the game keeps, and keeps F from the stage', async () => {
    const { binding, press, status } = await render();
    const stage = jest.fn();
    document.addEventListener('keydown', stage);

    await press('left-up', 'f', 'KeyF');

    document.removeEventListener('keydown', stage);
    expect(stage).not.toHaveBeenCalled();
    expect(binding('left-up').textContent?.trim()).toBe('W');
    expect(status()).toBe('F stays with pause, fullscreen and the menus.');
  });

  it('refuses the P key, and binds a key that prints P on another layout', async () => {
    const { binding, press } = await render();

    await press('left-boost', 'p', 'KeyP');
    expect(binding('left-boost').textContent?.trim()).toBe('Space');

    await press('left-boost', 'p', 'KeyR');
    expect(binding('left-boost').textContent?.trim()).toBe('R');
  });

  it('takes the number pad Enter as Enter', async () => {
    const { binding, press } = await render();

    await press('left-boost', 'Enter', 'NumpadEnter');

    expect(binding('left-boost').textContent?.trim()).toBe('Enter');
    expect(binding('right-boost').textContent?.trim()).toBe('Space');
  });

  it('keeps the release of the key it took from clicking again', async () => {
    const { binding, press } = await render();
    await press('left-up', 'i', 'KeyI');

    const release = new KeyboardEvent('keyup', {
      key: 'i',
      code: 'KeyI',
      cancelable: true,
    });
    binding('left-up').dispatchEvent(release);

    expect(release.defaultPrevented).toBe(true);
  });

  it('leaves the back button its mouseup, where it is kept from the page', async () => {
    const { fixture, binding } = await render();
    binding('left-weapon').click();
    await fixture.whenStable();

    const down = new MouseEvent('pointerdown', { button: 3, cancelable: true });
    binding('left-weapon').dispatchEvent(down);
    await fixture.whenStable();
    const up = new MouseEvent('mouseup', { button: 3, cancelable: true });
    binding('left-weapon').dispatchEvent(up);

    expect(down.defaultPrevented).toBe(false);
    expect(up.defaultPrevented).toBe(true);
    expect(binding('left-weapon').textContent?.trim()).toBe(
      'Back mouse button'
    );
  });

  it('takes the focus on a click, as WebKit gives a button none', async () => {
    const { binding } = await render();

    binding('right-up').click();

    expect(document.activeElement).toBe(binding('right-up'));
  });

  it('binds a mouse button to the boost, not to steering', async () => {
    const { fixture, binding, status } = await render();
    const pressMouse = async (id: string, button: number) => {
      binding(id).click();
      await fixture.whenStable();
      const event = new MouseEvent('pointerdown', { button, cancelable: true });
      binding(id).dispatchEvent(event);
      await fixture.whenStable();
      return event;
    };

    const boost = await pressMouse('right-boost', 2);
    expect(boost.defaultPrevented).toBe(true);
    expect(binding('right-boost').textContent?.trim()).toBe(
      'Right mouse button'
    );

    await pressMouse('left-up', 1);
    expect(binding('left-up').textContent?.trim()).toBe('W');
    expect(status()).toBe('Mouse buttons boost and fire, they cannot steer.');
  });

  it('resets to the defaults, and offers it only when something changed', async () => {
    const { fixture, binding, press, reset, status } = await render();
    expect(reset().disabled).toBe(true);

    await press('right-boost', 'l', 'KeyL');
    expect(reset().disabled).toBe(false);

    reset().click();
    await fixture.whenStable();

    expect(binding('right-boost').textContent?.trim()).toBe('Enter');
    expect(reset().disabled).toBe(true);
    expect(status()).toBe('The controls are back to their defaults.');
  });

  it('speaks German', async () => {
    TestBed.inject(GameSettingsService).set('language', 'de');
    const { binding, text } = await render();

    expect(text()).toContain('Linker Spieler');
    expect(binding('left-boost').textContent?.trim()).toBe('Leertaste');
    expect(text()).toContain('Auf Standard zurücksetzen');
  });
});
