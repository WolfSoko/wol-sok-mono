import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  DestroyRef,
  EnvironmentProviders,
  inject,
  Injectable,
  Injector,
  makeEnvironmentProviders,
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

  public readonly enabled = true;

  public constructor() {
    const subscription = inject(Router).events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.pageShown = false;
      } else if (event instanceof NavigationEnd) {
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

/** Ezoic's ads in the browser, in place of the server's reserved slots. */
export function provideEzoicAds(): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: AD_SLOTS, useClass: EzoicAds }]);
}
