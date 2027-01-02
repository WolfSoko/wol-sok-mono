import { TestBed } from '@angular/core/testing';
import {
  type FakeDoc,
  FakeFirebase,
  provideFakeGameCloud,
  settleSnapshots,
  timestampAt,
} from '@wolsok/feat-bacteria-cloud/testing';
import { GameLanguage } from '@wolsok/feat-bacteria-game-kit';
import { UsageHistoryComponent } from './usage-history.component';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 2026-10-30, 12:30 UTC, five days after the first snapshot. */
const NOW = Date.UTC(2026, 9, 30, 12, 30);
const NOON = Date.UTC(2026, 9, 30, 12);

/** The snapshot of an hour, written at its minute 17 as the function does. */
function hourly(hour: number, figures: FakeDoc): [string, FakeDoc] {
  const id = new Date(hour).toISOString().slice(0, 13).replace(/[-T]/g, '');
  return [
    `adminStats/h_${id}`,
    { ...figures, at: timestampAt(hour + 17 * 60_000) },
  ];
}

const STORED = Object.fromEntries([
  ['adminStats/now', { online: 99, at: timestampAt(NOW) }],
  hourly(NOON, { online: 4, playing: 2 }),
  hourly(NOON - HOUR, { online: 3 }),
  hourly(NOON - 3 * HOUR, { online: 8 }),
  hourly(NOON - 5 * DAY, { online: 6 }),
  hourly(NOON - 5 * DAY + HOUR, { online: 5, replaysToday: 7 }),
]);

async function render(
  docs: Record<string, FakeDoc> = STORED,
  { fromCache = false } = {}
) {
  const fake = new FakeFirebase({ docs });
  fake.fromCache = fromCache;
  TestBed.configureTestingModule({
    providers: [provideFakeGameCloud({ firebase: fake.connection() })],
  });
  const fixture = TestBed.createComponent(UsageHistoryComponent);
  const element: HTMLElement = fixture.nativeElement;
  const settle = async () => {
    fixture.detectChanges();
    await settleSnapshots();
    fixture.detectChanges();
  };
  await settle();
  const slider = () =>
    element.querySelector('[role="slider"]') as HTMLElement | null;
  return {
    fake,
    fixture,
    element,
    settle,
    slider,
    choose: async (label: string) => {
      [...element.querySelectorAll('mat-button-toggle button')]
        .find((button) => button.textContent?.trim() === label)
        ?.dispatchEvent(new MouseEvent('click'));
      await settle();
    },
    press: (key: string, modifiers: KeyboardEventInit = {}) => {
      slider()?.dispatchEvent(
        new KeyboardEvent('keydown', { key, cancelable: true, ...modifiers })
      );
      fixture.detectChanges();
    },
    heads: () =>
      [...element.querySelectorAll('.value')].map((e) => e.textContent),
    text: () => element.textContent?.replace(/\s+/g, ' ') ?? '',
  };
}

describe('UsageHistoryComponent', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
  });
  afterEach(() => jest.restoreAllMocks());

  it('starts with 48 hours, live, one chart per figure at the newest snapshot', async () => {
    const { element, fake, heads, text } = await render();
    expect(
      [...element.querySelectorAll('h3')].map((title) => title.textContent)
    ).toEqual([
      'Online',
      'In a match',
      'Active (24 h)',
      'Matches running',
      'Replays stored that day',
    ]);
    expect(heads()).toEqual(['4', '2', '0', '0', '0']);
    expect(text()).toContain('30/10/2026, 12:00');
    expect(fake.queries).toEqual([
      [
        'adminStats',
        ['where', 'at', '>=', timestampAt(NOON - 47 * HOUR)],
        ['orderBy', 'at', 'desc'],
        ['limit', 49],
      ],
    ]);
    expect(fake.openListeners()).toEqual(['adminStats']);
  });

  it('follows a new snapshot', async () => {
    const { fake, heads, settle } = await render();
    fake.put(...hourly(NOON, { online: 12 }));
    await settle();
    expect(heads()[0]).toBe('12');
  });

  it('waits for the server before it draws a live range from the cache', async () => {
    const { fake, heads, settle } = await render(STORED, { fromCache: true });
    expect(heads()).toEqual([]);

    fake.fromCache = false;
    fake.resend();
    await settle();
    expect(heads()[0]).toBe('4');
  });

  it('keeps a drawn live range when a later snapshot comes from the cache', async () => {
    const { fake, heads, settle } = await render();
    fake.fromCache = true;
    fake.put(...hourly(NOON, { online: 12 }));
    await settle();
    expect(heads()[0]).toBe('4');

    fake.fromCache = false;
    fake.resend();
    await settle();
    expect(heads()[0]).toBe('12');
  });

  it('keeps its number of points when left open past the hour', async () => {
    const full = Object.fromEntries(
      Array.from({ length: 48 }, (_, i) =>
        hourly(NOON - i * HOUR, { online: i })
      )
    );
    const { fake, heads, press, settle, slider, text } = await render(full);
    for (const passed of [1, 2, 3]) {
      jest.spyOn(Date, 'now').mockReturnValue(NOW + passed * HOUR);
      fake.put(...hourly(NOON + passed * HOUR, { online: 100 + passed }));
    }
    await settle();

    expect(slider()?.getAttribute('aria-valuemax')).toBe('47');
    expect(heads()[0]).toBe('103');
    expect(text()).toContain('30/10/2026, 15:00');
    expect(text()).not.toContain('No snapshots in this range');
    press('Home');
    expect(heads()[0]).toBe('44');
  });

  it('shows 90 days as daily highs, read once, today not over', async () => {
    const { element, fake, choose, press, heads, text } = await render();
    await choose('90 days');

    expect(fake.openListeners()).toEqual([]);
    expect(fake.queries.at(-1)?.[1]).toEqual([
      'where',
      'at',
      '>=',
      timestampAt(Date.UTC(2026, 9, 30) - 89 * DAY),
    ]);
    expect(text()).toContain('The highest hourly value of each day (UTC)');
    expect(text()).toContain('30/10/2026 (so far)');
    expect(heads()[0]).toBe('8');
    expect(text()).toContain('No snapshots in this range before 25/10/2026');

    for (let i = 0; i < 5; i++) {
      press('ArrowLeft');
    }
    expect(text()).toContain('25/10/2026');
    expect(heads()).toEqual(['6', '0', '0', '0', '7']);
    expect(element.querySelector('.dots')?.getAttribute('d')).not.toBe('');
  });

  it('says from when on there are snapshots, but not for a full range', async () => {
    const { text, choose } = await render(
      Object.fromEntries(
        Array.from({ length: 30 }, (_, i) =>
          hourly(NOON - i * HOUR, { online: i })
        )
      )
    );
    expect(text()).toContain(
      'No snapshots in this range before 29/10/2026, 07:00'
    );
    await choose('24 h');
    expect(text()).not.toContain('before');
  });

  it('reads the values by keyboard, a missing hour as such', async () => {
    const { slider, press, heads } = await render();
    expect(slider()?.getAttribute('aria-valuenow')).toBe('47');
    press('ArrowLeft', { altKey: true });
    expect(heads()[0]).toBe('4');
    press('ArrowLeft');
    expect(heads()[0]).toBe('3');
    press('ArrowLeft');
    expect(heads()[0]).toBe('–');
    expect(slider()?.getAttribute('aria-valuetext')).toBe(
      '30/10/2026, 10:00: no snapshot'
    );
    press('ArrowLeft');
    expect(slider()?.getAttribute('aria-valuetext')).toBe(
      '30/10/2026, 09:00: Online 8, In a match 0, Active (24 h) 0, Matches running 0, Replays stored that day 0'
    );
    press('Home');
    press('ArrowLeft');
    expect(slider()?.getAttribute('aria-valuenow')).toBe('0');
    press('End');
    press('ArrowRight');
    expect(slider()?.getAttribute('aria-valuenow')).toBe('47');
  });

  it('marks the point of one chart in all of them', async () => {
    const { element, fixture } = await render();
    const svg = element.querySelector('svg') as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 0, width: 47 }) as DOMRect;
    svg.dispatchEvent(new MouseEvent('pointermove', { clientX: 46 }));
    fixture.detectChanges();
    const cursors = [...element.querySelectorAll('.cursor')].map((cursor) =>
      Number(cursor.getAttribute('x1'))
    );
    expect(cursors).toHaveLength(5);
    expect(new Set(cursors)).toEqual(new Set([(46 / 47) * 100]));
  });

  it('says so when a range has no snapshots', async () => {
    const { element, text } = await render({});
    expect(text()).toContain('No snapshots in this range.');
    expect(element.querySelector('svg')).toBeNull();
  });

  it('says so when the snapshots cannot be read, live or once', async () => {
    const logged = jest.spyOn(console, 'error').mockImplementation();
    const { fake, text, choose } = await render();
    fake.refused.add('adminStats');
    await choose('7 days');
    expect(text()).toContain('Could not read the usage history.');
    await choose('30 days');
    expect(text()).toContain('Could not read the usage history.');
    expect(logged).toHaveBeenCalledTimes(2);
  });

  it('does not pass the cache off as 90 days when offline, and reads again', async () => {
    jest.spyOn(console, 'error').mockImplementation();
    const { element, fake, text, choose, heads, settle } = await render();
    fake.offline = true;
    await choose('90 days');
    expect(text()).toContain('Could not read the usage history.');

    fake.offline = false;
    element.querySelector<HTMLButtonElement>('button.reload')?.click();
    await settle();
    expect(text()).not.toContain('Could not read the usage history.');
    expect(heads()[0]).toBe('8');
  });

  it('reads a daily range again on demand, past midnight as the new day', async () => {
    const { element, choose, settle, text } = await render();
    expect(element.querySelector('button.reload')).toBeNull();
    await choose('30 days');
    expect(text()).toContain('Today is not over yet');

    jest.spyOn(Date, 'now').mockReturnValue(NOW + DAY);
    element.querySelector<HTMLButtonElement>('button.reload')?.click();
    await settle();
    expect(text()).toContain('30/10/2026');
    expect(text()).not.toContain('(so far)');
    // The new day has no snapshot yet, so nothing of it is drawn.
    expect(text()).not.toContain('Today is not over yet');
  });

  describe('as midnight UTC passes', () => {
    const MIDNIGHT = Date.UTC(2026, 9, 31);
    const MINUTE = 60_000;

    beforeEach(() =>
      jest.useFakeTimers({ doNotFake: ['Date', 'nextTick', 'setImmediate'] })
    );
    afterEach(() => jest.useRealTimers());

    const setClock = (time: number) =>
      jest.spyOn(Date, 'now').mockReturnValue(time);

    /** The texts and the charts' dashed line or hollow dot go together. */
    function expectOpenDay(element: HTMLElement, isOpen: boolean): void {
      const text = element.textContent ?? '';
      const isDrawnOpen = [
        ...element.querySelectorAll('.line.open, .ring'),
      ].some((path) => path.getAttribute('d'));
      expect(text.includes('(so far)')).toBe(isOpen);
      expect(text.includes('Today is not over yet')).toBe(isOpen);
      expect(isDrawnOpen).toBe(isOpen);
    }

    /** Asks for 30 days a second before midnight, answered a second after. */
    async function readAcrossMidnight(docs: Record<string, FakeDoc>) {
      const { element, fixture, settle } = await render(docs);
      setClock(MIDNIGHT - 1000);
      [...element.querySelectorAll('mat-button-toggle button')]
        .find((button) => button.textContent?.trim() === '30 days')
        ?.dispatchEvent(new MouseEvent('click'));
      fixture.detectChanges();
      setClock(MIDNIGHT + 1000);
      await settle();
      return element;
    }

    it('calls the day open until it is over, without a new read', async () => {
      const { element, fake, fixture, choose } = await render();
      await choose('30 days');
      const reads = fake.queries.length;

      setClock(MIDNIGHT - 1);
      jest.advanceTimersByTime(MINUTE);
      fixture.detectChanges();
      expectOpenDay(element, true);

      setClock(MIDNIGHT);
      jest.advanceTimersByTime(MINUTE);
      fixture.detectChanges();
      expectOpenDay(element, false);
      expect(fake.queries).toHaveLength(reads);
    });

    it('calls no day open when the answer comes after it ended', async () => {
      expectOpenDay(await readAcrossMidnight(STORED), false);
    });

    it('calls the new day open at once when the answer holds it', async () => {
      const newDay = Object.fromEntries([hourly(MIDNIGHT, { online: 1 })]);
      const element = await readAcrossMidnight({ ...STORED, ...newDay });
      expect(element.textContent).toContain('31/10/2026');
      expectOpenDay(element, true);
    });

    it('stops its clock with the view', async () => {
      const { fixture } = await render();
      const running = jest.getTimerCount();
      fixture.destroy();
      expect(jest.getTimerCount()).toBe(running - 1);
    });
  });

  it('does not start a second read while one is running', async () => {
    const { element, fake, choose, fixture } = await render();
    await choose('90 days');
    const reads = fake.queries.length;
    const reload = element.querySelector<HTMLButtonElement>('button.reload');
    reload?.click();
    fixture.detectChanges();
    reload?.click();
    fixture.detectChanges();
    expect(fake.queries).toHaveLength(reads + 1);
  });

  it('drops the answer to a range left before it came', async () => {
    const { fixture, choose, text } = await render();
    const toggles = fixture.nativeElement.querySelectorAll(
      'mat-button-toggle button'
    );
    toggles[4].click();
    fixture.detectChanges();
    await choose('24 h');
    expect(text()).toContain('Hourly values');
    expect(text()).toContain('30/10/2026, 12:00');
  });

  it('ends its listener with the view', async () => {
    const { fake, fixture } = await render();
    fixture.destroy();
    expect(fake.openListeners()).toEqual([]);
  });

  it('speaks German', async () => {
    const { fixture, text } = await render();
    TestBed.inject(GameLanguage).setLanguage('de');
    fixture.detectChanges();
    expect(text()).toContain('Nutzungsverlauf');
    expect(text()).toContain('90 Tage');
    expect(text()).toContain('30.10.26, 12:00');
  });
});
