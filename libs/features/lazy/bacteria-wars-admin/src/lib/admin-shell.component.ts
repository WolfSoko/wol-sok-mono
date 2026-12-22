import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatTabsModule } from '@angular/material/tabs';
import { MatToolbarModule } from '@angular/material/toolbar';
import { Meta, Title } from '@angular/platform-browser';
import {
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { SPLASH_ID } from '@wolsok/feat-shared-bacteria-engine/site';
import { AdminAccessService } from './access/admin-access.service';
import {
  AdminI18n,
  type AdminTextKey,
  AdminTextPipe,
} from './i18n/admin-i18n.service';

/** The views' tabs; a player opens from the other lists. */
const TABS: readonly { path: string; label: AdminTextKey }[] = [
  { path: '.', label: 'nav.overview' },
  { path: 'profiles', label: 'nav.profiles' },
  { path: 'leaderboards', label: 'nav.leaderboards' },
  { path: 'replays', label: 'nav.replays' },
  { path: 'balance', label: 'nav.balance' },
  { path: 'toggles', label: 'nav.toggles' },
  { path: 'bans', label: 'nav.bans' },
  { path: 'audit', label: 'nav.audit' },
];

/**
 * The admin area's frame: the title, a link back to the game, its views'
 * tabs once the owner is in, and sign-out. Keeps search engines out of every
 * admin view, and takes down the page's loading splash, which only the game
 * would.
 */
@Component({
  selector: 'feat-lazy-bac-admin-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AdminTextPipe,
    MatButtonModule,
    MatTabsModule,
    MatToolbarModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
  ],
  template: `
    <mat-toolbar>
      <h1>{{ 'title' | adminT }}</h1>
      <span class="spacer"></span>
      <a mat-button routerLink="/">{{ 'toGame' | adminT }}</a>
      @if (access.access() === 'granted' || access.access() === 'no-access') {
        <button mat-button type="button" (click)="signOut()">
          {{ 'gate.signOut' | adminT }}
        </button>
      }
    </mat-toolbar>
    @if (signOutFailed()) {
      <p class="failed" role="alert">{{ 'gate.signOutFailed' | adminT }}</p>
    }
    @if (access.access() === 'granted') {
      <nav mat-tab-nav-bar [tabPanel]="panel">
        @for (tab of tabs; track tab.path) {
          <a
            mat-tab-link
            [routerLink]="tab.path"
            routerLinkActive
            #active="routerLinkActive"
            [routerLinkActiveOptions]="{ exact: tab.path === '.' }"
            [active]="active.isActive"
          >
            {{ tab.label | adminT }}
          </a>
        }
      </nav>
    }
    <mat-tab-nav-panel #panel>
      <main>
        <router-outlet />
      </main>
    </mat-tab-nav-panel>
  `,
  styles: `
    /* The remote's prebuilt Material theme (pink-bluegrey) is dark and
       sets no system tokens: the frame gives its surface. */
    :host {
      display: block;
      min-height: 100dvh;
      background: #303030;
      color: rgb(255 255 255 / 87%);
    }
    h1 {
      font-size: 1.25rem;
      font-weight: 500;
      margin: 0;
    }
    .spacer {
      flex: 1;
    }
    .failed {
      color: #ff8a80;
      margin: 0.5rem 1rem;
    }
    main {
      padding: 1rem;
      max-width: 72rem;
      margin: 0 auto;
    }
  `,
})
export class AdminShellComponent {
  protected readonly access = inject(AdminAccessService);
  protected readonly tabs = TABS;
  /** The access a sign-out failed in; the alert goes once the access changes. */
  private readonly signOutFailedIn = signal<string | null>(null);
  protected readonly signOutFailed = computed(
    () => this.signOutFailedIn() === this.access.access()
  );
  private readonly router = inject(Router);

  /**
   * Signs out, then lets the guard run again, so the gate replaces the view.
   * A refused sign-out keeps the view and says so.
   */
  protected async signOut(): Promise<void> {
    this.signOutFailedIn.set(null);
    if (!(await this.access.signOut())) {
      this.signOutFailedIn.set(this.access.access());
      return;
    }
    await this.router.navigateByUrl(this.router.url, {
      onSameUrlNavigation: 'reload',
    });
  }

  public constructor() {
    inject(DOCUMENT).getElementById(SPLASH_ID)?.remove();
    const meta = inject(Meta);
    const title = inject(Title);
    const i18n = inject(AdminI18n);
    const robots = meta.getTag('name="robots"')?.content ?? null;
    meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    title.setTitle(i18n.t('title'));
    inject(DestroyRef).onDestroy(() => {
      if (robots === null) {
        meta.removeTag('name="robots"');
      } else {
        meta.updateTag({ name: 'robots', content: robots });
      }
    });
  }
}
