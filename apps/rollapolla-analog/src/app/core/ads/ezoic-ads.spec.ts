import { ApplicationRef, Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AD_SLOTS, AdSlots } from './ad-slots';
import { provideEzoicAds } from './ezoic-ads';

type Call = [name: string, ...ids: number[]];
type EzoicWindow = typeof globalThis & { ezstandalone?: unknown };

@Component({ template: '' })
class PageComponent {}

/** A page with a slot, which registers as the router activates the page. */
@Component({ template: '' })
class SlotPageComponent {
  constructor() {
    inject(AD_SLOTS).register(102);
  }
}

describe('EzoicAds', () => {
  let calls: Call[];

  /** Ezoic's queue as index.html sets it up, run like sa.min.js runs it. */
  function installEzoic(): void {
    calls = [];
    const ezstandalone = {
      cmd: [] as (() => void)[],
      showAds: (...ids: number[]) => calls.push(['showAds', ...ids]),
      destroyPlaceholders: (...ids: number[]) =>
        calls.push(['destroyPlaceholders', ...ids]),
    };
    ezstandalone.cmd.push = (...commands: (() => void)[]) => {
      commands.forEach((command) => command());
      return 0;
    };
    (globalThis as EzoicWindow).ezstandalone = ezstandalone;
  }

  beforeEach(() => installEzoic());

  afterEach(() => {
    delete (globalThis as EzoicWindow).ezstandalone;
  });

  async function start(): Promise<AdSlots> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: PageComponent },
          { path: 'polls', component: PageComponent },
          { path: 'browse', component: SlotPageComponent },
        ]),
        provideEzoicAds(),
      ],
    });
    const slots = TestBed.inject(AD_SLOTS);
    await navigate('/');
    return slots;
  }

  async function navigate(url: string): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(url);
    await render();
  }

  async function render(): Promise<void> {
    TestBed.inject(ApplicationRef).tick();
    await new Promise((resolve) => setTimeout(resolve));
  }

  it('shows the slots', async () => {
    expect((await start()).enabled).toBe(true);
  });

  it('requests every placeholder of the page once, after the page rendered', async () => {
    await start();
    calls.length = 0;

    await navigate('/browse');

    expect(calls).toEqual([['showAds']]);
  });

  it('starts a new page view on each navigation, also for pages without slots', async () => {
    await start();

    await navigate('/polls');
    await navigate('/');

    expect(calls).toEqual([['showAds'], ['showAds'], ['showAds']]);
  });

  it('requests a slot that renders later on the same page on its own', async () => {
    const slots = await start();
    calls.length = 0;

    slots.register(103);
    await render();

    expect(calls).toEqual([['showAds', 103]]);
  });

  it('tears a slot down when it leaves the page', async () => {
    const slots = await start();
    slots.register(103);
    await render();
    calls.length = 0;

    slots.unregister(103);

    expect(calls).toEqual([['destroyPlaceholders', 103]]);
  });

  it('calls nothing where the ad script is missing (blocked)', async () => {
    delete (globalThis as EzoicWindow).ezstandalone;
    calls = [];

    const slots = await start();
    slots.register(101);
    await render();
    slots.unregister(101);

    expect(calls).toEqual([]);
  });

  it('only queues while the ad script still loads', async () => {
    const queue: (() => void)[] = [];
    (globalThis as EzoicWindow).ezstandalone = { cmd: queue };

    await start();

    expect(queue).toHaveLength(1);
  });
});
