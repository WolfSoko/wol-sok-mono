import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AD_SLOTS, AdSlots } from './ad-slots';
import { provideEzoicAds } from './ezoic-ads';

type Call = [name: string, ...ids: number[]];
type EzoicWindow = typeof globalThis & { ezstandalone?: unknown };

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class PageComponent {}

/** A page with a slot, which registers as the router activates the page. */
@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class SlotPageComponent {
  constructor() {
    inject(AD_SLOTS).register(102);
  }
}

/** A slot that registers as Angular creates it. */
@Component({
  selector: 'rap-test-slot',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SlotComponent implements OnInit {
  private readonly slots = inject(AD_SLOTS);

  public ngOnInit(): void {
    this.slots.register(103);
  }
}

/**
 * A page whose slot sits in a control-flow block, which Angular creates
 * only while it renders the page, after the router's NavigationEnd.
 */
@Component({
  imports: [SlotComponent],
  template: '@if (shown()) { <rap-test-slot /> }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class BlockSlotPageComponent {
  protected readonly shown = signal(true);
}

describe('EzoicAds', () => {
  let calls: Call[];
  let harness: RouterTestingHarness;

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

  /** The app with its routes; nothing has injected the slots yet. */
  async function start(url = '/'): Promise<AdSlots> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: PageComponent },
          { path: 'polls', component: PageComponent },
          { path: 'browse', component: SlotPageComponent },
          { path: 'poll', component: BlockSlotPageComponent },
        ]),
        provideEzoicAds(),
      ],
    });
    harness = await RouterTestingHarness.create();
    await navigate(url);
    return TestBed.inject(AD_SLOTS);
  }

  async function navigate(url: string): Promise<void> {
    await harness.navigateByUrl(url);
    await render();
  }

  async function render(): Promise<void> {
    TestBed.inject(ApplicationRef).tick();
    await new Promise((resolve) => setTimeout(resolve));
  }

  it('shows the slots', async () => {
    expect((await start()).enabled).toBe(true);
  });

  it('requests every placeholder of a new page once, after the page rendered', async () => {
    await start();
    calls.length = 0;

    await navigate('/browse');

    expect(calls).toEqual([['showAds']]);
  });

  it('starts the first page view also where a slot is created only while the page renders', async () => {
    await start('/poll');

    expect(calls).toEqual([['showAds']]);
  });

  it('starts a new page view on each new path, also for pages without slots', async () => {
    const slots = await start();

    await navigate('/polls');
    await navigate('/');

    expect(calls).toEqual([['showAds'], ['showAds'], ['showAds']]);
    expect(slots.pageViews()).toBe(3);
  });

  it('starts no new page view when only the query or the hash changes', async () => {
    const slots = await start('/polls');

    await navigate('/polls?q=pi');
    await navigate('/polls?q=pizza&sort=new');
    await navigate('/polls?q=pizza#top');

    expect(calls).toEqual([['showAds']]);
    expect(slots.pageViews()).toBe(1);
  });

  it('still requests a slot that renders while only the query changes', async () => {
    const slots = await start('/polls');
    calls.length = 0;

    await TestBed.inject(Router).navigateByUrl('/polls?q=pi');
    slots.register(103);
    await render();

    expect(calls).toEqual([['showAds', 103]]);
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
