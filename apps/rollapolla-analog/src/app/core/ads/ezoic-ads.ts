import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  DestroyRef,
  EnvironmentProviders,
  inject,
  Injectable,
  Injector,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
  signal,
} from '@angular/core';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
} from '@angular/router';
import { AD_SLOTS, AdSlots } from './ad-slots';

/** Ezoic's ad script (`sa.min.js`), as far as RollaPolla calls it. */
interface EzStandalone {
  readonly cmd: (() => void)[];
  showAds(...placeholderIds: number[]): void;
  destroyPlaceholders(...placeholderIds: number[]): void;
}

type EzoicWindow = Window & { ezstandalone?: EzStandalone };

/**
 * Ezoic's ads in the single-page app (#3467): one `showAds()` after each
 * page has rendered (a new page view, which also requests every
 * placeholder then in the page), `showAds(id)` for a slot that renders
 * later on the same page, `destroyPlaceholders(id)` for one that leaves.
 * A page view is a change of the path: a navigation that changes only the
 * query or the hash (the search on /polls) requests nothing again.
 * Every call goes through Ezoic's queue (`ezstandalone.cmd`, set up in
 * index.html), so it waits for the ad script; where the script is blocked,
 * nothing is called. Browser only, production only (`main.ts`).
 */
@Injectable()
export class EzoicAds implements AdSlots {
  private readonly window = inject(DOCUMENT).defaultView as EzoicWindow | null;
  private readonly injector = inject(Injector);
  /** Whether this page view's `showAds()` has run. */
  private pageShown = false;
  /** The path of the page view `pageShown` is about, once one started. */
  private shownPath: string | null = null;

  private readonly pageViewCount = signal(0);

  public readonly enabled = true;
  public readonly pageViews = this.pageViewCount.asReadonly();

  public constructor() {
    const subscription = inject(Router).events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        // slots of a new page wait for its showAds(); the same page goes on
        this.pageShown &&= pathOf(event.url) === this.shownPath;
      } else if (event instanceof NavigationEnd) {
        const path = pathOf(event.urlAfterRedirects);
        if (path === this.shownPath) {
          this.pageShown = true;
          return;
        }
        this.shownPath = path;
        this.pageViewCount.update((count) => count + 1);
        // the slots render as visible again before the request
        this.afterRender(() => {
          this.pageShown = true;
          this.call((ezoic) => ezoic.showAds());
        });
      } else if (
        event instanceof NavigationCancel ||
        event instanceof NavigationError
      ) {
        // the page stayed: its page view goes on
        this.pageShown = true;
      }
    });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }

  public register(placeholderId: number): void {
    // a slot of a new page waits for the page view's showAds()
    if (!this.pageShown) return;
    this.afterRender(() => this.call((ezoic) => ezoic.showAds(placeholderId)));
  }

  public unregister(placeholderId: number): void {
    this.call((ezoic) => ezoic.destroyPlaceholders(placeholderId));
  }

  private afterRender(action: () => void): void {
    afterNextRender(action, { injector: this.injector });
  }

  private call(command: (ezoic: EzStandalone) => void): void {
    const queue = this.window?.ezstandalone?.cmd;
    if (!queue) return;
    queue.push(() => {
      const ezoic = this.window?.ezstandalone;
      if (ezoic) command(ezoic);
    });
  }
}

/** The URL's path, without query and hash. */
function pathOf(url: string): string {
  return url.split(/[?#]/, 1)[0];
}

/**
 * Ezoic's ads in the browser, in place of the server's reserved slots.
 * Created at start, so it sees the first NavigationEnd even where the
 * first slot appears only later, inside a control-flow block.
 */
export function provideEzoicAds(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: AD_SLOTS, useClass: EzoicAds },
    provideEnvironmentInitializer(() => inject(AD_SLOTS)),
  ]);
}
