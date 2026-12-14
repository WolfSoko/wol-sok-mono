import { TestBed } from '@angular/core/testing';
import { By, Meta, Title } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { Subject, throwError } from 'rxjs';
import { RouterTestingHarness } from '@angular/router/testing';
import { PollsRepoAdapterMock } from '../adapter/polls-repo-adapter-mock.service';
import { PollPage, PollsRepoPort } from '../ports/polls-repo.port';
import { stubIntersectionObserver } from '../core/endless-scroll/intersection-observer.mock';
import { AD_SLOTS } from '../core/ads/ad-slots';
import { precedes, RecordingAdSlots } from '../core/ads/ad-slots.mock';
import PollsPageComponent from './polls.page';

describe('PollsPageComponent', () => {
  let repo: PollsRepoAdapterMock;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [NoopAnimationsModule],
      providers: [
        provideRouter([{ path: 'polls', component: PollsPageComponent }]),
        { provide: PollsRepoPort, useClass: PollsRepoAdapterMock },
        { provide: AD_SLOTS, useClass: RecordingAdSlots },
      ],
    });
    repo = TestBed.inject(PollsRepoPort) as PollsRepoAdapterMock;
    const pizza = await repo.createPoll({
      question: 'Pizza or pasta?',
      options: ['Pizza', 'Pasta'],
      listed: true,
    });
    await repo.createPoll({
      question: 'Best hiking area?',
      options: ['Alps', 'Pyrenees'],
      listed: true,
    });
    await repo.createPoll({
      question: 'Secret team lunch?',
      options: ['Pizza', 'Sushi'],
    });
    await repo.vote(repo.polls()[pizza], 0);
    // created in the same millisecond otherwise, which leaves "new" undecided
    repo.polls()[pizza].createdAt = new Date(Date.now() - 60_000);
    harness = await RouterTestingHarness.create();
  });

  it('lists the open listed polls, hottest first', async () => {
    await harness.navigateByUrl('/polls');

    expect(results()).toEqual(['Pizza or pasta?', 'Best hiking area?']);
    expect(TestBed.inject(Title).getTitle()).toBe('Browse polls | RollaPolla');
  });

  it('shows its ad between the search field and the list', async () => {
    await harness.navigateByUrl('/polls');
    const page: HTMLElement = harness.routeNativeElement as HTMLElement;

    const slot = page.querySelector('[data-testid="ad-slot"]');
    const search = page.querySelector('[data-testid="poll-search-input"]');
    const list = page.querySelector('[data-testid="poll-search-results"]');
    expect(slot?.querySelector('#ezoic-pub-ad-placeholder-102')).not.toBeNull();
    expect(search && slot && precedes(search, slot)).toBe(true);
    expect(slot && list && precedes(slot, list)).toBe(true);
  });

  it('describes the search page as its own page, not as the home page', async () => {
    await harness.navigateByUrl('/polls?q=pizza');
    const meta = TestBed.inject(Meta);

    expect(meta.getTag('name="description"')?.content).toContain(
      'Browse public polls'
    );
    expect(meta.getTag('property="og:url"')?.content).toBe(
      'https://rollapolla.com/polls'
    );
  });

  it('searches as you type and keeps the search in the URL', async () => {
    await harness.navigateByUrl('/polls');

    type('PIZZA');
    await harness.fixture.whenStable();

    expect(results()).toEqual(['Pizza or pasta?']);
    expect(TestBed.inject(Router).url).toBe('/polls?q=PIZZA');
  });

  it('starts from the search in the URL and sorts by newest', async () => {
    await harness.navigateByUrl('/polls?q=a&sort=new');

    expect(results()).toEqual(['Best hiking area?', 'Pizza or pasta?']);
  });

  it('offers to create a poll when nothing matches', async () => {
    await harness.navigateByUrl('/polls?q=unicorns');

    expect(query('poll-search-empty')).not.toBeNull();
    expect(query('poll-search-count').nativeElement.textContent).toContain(
      '0 polls'
    );
  });

  it('loads the next polls when the end of the list comes into view', async () => {
    const endInView = stubIntersectionObserver();
    for (let i = 1; i <= 25; i++) {
      await repo.createPoll({
        question: `Extra poll ${i}?`,
        options: ['a', 'b'],
        listed: true,
      });
    }
    await harness.navigateByUrl('/polls');

    expect(results()).toHaveLength(20);
    expect(query('poll-search-count').nativeElement.textContent).toContain(
      '20+ polls'
    );

    endInView(true);
    await harness.fixture.whenStable();

    expect(results()).toHaveLength(27);
    expect(query('poll-search-count').nativeElement.textContent).toContain(
      '27 polls'
    );
    expect(query('endless-scroll-end').query(By.css('mat-spinner'))).toBeNull();
  });

  it('lays the loading wave behind the spinner until the polls are there', async () => {
    const page$ = new Subject<PollPage>();
    vi.spyOn(repo, 'watchPublicPolls').mockReturnValue(page$);
    await harness.navigateByUrl('/polls');
    const main = harness.routeNativeElement!.querySelector('main')!;
    expect(
      harness.routeDebugElement!.query(By.css('main > mat-spinner'))
    ).not.toBeNull();
    expect(main.getAttribute('aria-busy')).toBe('true');

    page$.next({ polls: Object.values(repo.polls()), hasMore: false });
    await harness.fixture.whenStable();

    expect(results()).not.toEqual([]);
    expect(main.hasAttribute('aria-busy')).toBe(false);
  });

  it('tries again when the visitor switches the order after a failed load', async () => {
    const watchPublicPolls = repo.watchPublicPolls.bind(repo);
    vi.spyOn(repo, 'watchPublicPolls').mockImplementation((sort, count) =>
      sort === 'hot'
        ? throwError(() => new Error('failed-precondition: index building'))
        : watchPublicPolls(sort, count)
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await harness.navigateByUrl('/polls');
    expect(query('poll-search-error')).not.toBeNull();

    query('sort-new').query(By.css('button')).nativeElement.click();
    await harness.fixture.whenStable();

    expect(query('poll-search-error')).toBeNull();
    expect(results()).toEqual(['Best hiking area?', 'Pizza or pasta?']);
  });

  function results(): string[] {
    return harness
      .routeDebugElement!.queryAll(
        By.css('[data-testid^="search-result-"] .question')
      )
      .map((question) => question.nativeElement.textContent.trim());
  }

  function type(text: string): void {
    const input = query('poll-search-input').nativeElement as HTMLInputElement;
    input.value = text;
    input.dispatchEvent(new Event('input'));
  }

  function query(testId: string) {
    return harness.routeDebugElement!.query(
      By.css(`[data-testid="${testId}"]`)
    );
  }
});
