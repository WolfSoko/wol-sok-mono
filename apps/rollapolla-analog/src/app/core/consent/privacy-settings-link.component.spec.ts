import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { PrivacySettingsLinkComponent } from './privacy-settings-link.component';

type GatekeeperWindow = typeof globalThis & {
  ezCMP?: { generateCMPFromPrivacyCenter?: () => void };
};

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class PageComponent {}

describe('PrivacySettingsLinkComponent', () => {
  afterEach(() => {
    delete (globalThis as GatekeeperWindow).ezCMP;
  });

  async function render(): Promise<HTMLAnchorElement> {
    TestBed.configureTestingModule({
      imports: [PrivacySettingsLinkComponent],
      providers: [
        provideRouter([
          { path: '', component: PageComponent },
          { path: 'privacy', component: PageComponent },
        ]),
      ],
    });
    const fixture = TestBed.createComponent(PrivacySettingsLinkComponent);
    await fixture.whenStable();
    return fixture.nativeElement.querySelector(
      '[data-testid="privacy-settings-link"]'
    );
  }

  function click(
    link: HTMLAnchorElement,
    init: MouseEventInit = {}
  ): MouseEvent {
    const event = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      ...init,
    });
    link.dispatchEvent(event);
    return event;
  }

  it('links to the section on changing your choices, also without JavaScript', async () => {
    const link = await render();

    expect(link.textContent?.trim()).toBe('Privacy settings');
    expect(link.getAttribute('href')).toBe('/privacy#choices');
  });

  it("reopens Gatekeeper's consent window where Gatekeeper offers it", async () => {
    const reopen = vi.fn();
    (globalThis as GatekeeperWindow).ezCMP = {
      generateCMPFromPrivacyCenter: reopen,
    };
    const link = await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');

    const event = click(link);

    expect(reopen).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('calls Gatekeeper with its own object, as its floating button does', async () => {
    const cmp = {
      opened: false,
      generateCMPFromPrivacyCenter(this: { opened: boolean }) {
        this.opened = true;
      },
    };
    (globalThis as GatekeeperWindow).ezCMP = cmp;

    click(await render());

    expect(cmp.opened).toBe(true);
  });

  it('leaves the link to the browser where Gatekeeper is missing (blocked, renamed)', async () => {
    (globalThis as GatekeeperWindow).ezCMP = {};
    const link = await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    // jsdom cannot load pages: stop the default only after the component
    link.addEventListener('click', (event) => {
      expect(event.defaultPrevented).toBe(false);
      event.preventDefault();
    });

    click(link);

    expect(navigate).not.toHaveBeenCalled();
    expect.assertions(2);
  });

  it('leaves a click with a modifier key to the browser (new tab)', async () => {
    const reopen = vi.fn();
    (globalThis as GatekeeperWindow).ezCMP = {
      generateCMPFromPrivacyCenter: reopen,
    };

    const event = click(await render(), { ctrlKey: true });

    expect(reopen).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });
});
