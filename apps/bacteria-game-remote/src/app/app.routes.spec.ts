import { Route } from '@angular/router';
import {
  ADMIN_PATH,
  LEGAL_NOTICE_PATH,
  PRIVACY_POLICY_PATH,
  WATCH_PARAM,
  WATCH_PATH,
} from '@wolsok/feat-shared-bacteria-engine/site';
import { appRoutes } from './app.routes';
import { gameRoutes } from './game.routes';
import { ImpressumComponent } from './impressum/impressum.component';
import { PrivacyComponent } from './privacy/privacy.component';
import { WatchPageComponent } from './watch/watch-page';

/** The route of `path`; fails the spec when there is none. */
function routeOf(path: string): Route {
  const route = appRoutes.find((candidate) => candidate.path === path);
  if (!route) throw new Error(`appRoutes has no route "${path}"`);
  return route;
}

describe('appRoutes', () => {
  // Every page is a lazy chunk of its own: a loader that names a missing
  // export or a moved file would fail only when a visitor opens the page.
  it.each([
    [PRIVACY_POLICY_PATH, PrivacyComponent],
    [LEGAL_NOTICE_PATH, ImpressumComponent],
    [`${WATCH_PATH}/:${WATCH_PARAM}`, WatchPageComponent],
  ])('loads the component of /%s', async (path, component) => {
    await expect(routeOf(path).loadComponent?.()).resolves.toBe(component);
  });

  it("loads the owner's admin area as routes of its own", async () => {
    const routes = await routeOf(ADMIN_PATH).loadChildren?.();

    expect(Array.isArray(routes)).toBe(true);
    expect((routes as Route[]).length).toBeGreaterThan(0);
  });

  it('loads the game under the empty path', async () => {
    await expect(routeOf('').loadChildren?.()).resolves.toBe(gameRoutes);
  });

  it('keeps the replay viewer and the admin area out of search engines', () => {
    expect(routeOf(`${WATCH_PATH}/:${WATCH_PARAM}`).data).toEqual({
      noindex: true,
    });
    expect(routeOf(ADMIN_PATH).data).toEqual({ noindex: true });
  });
});
