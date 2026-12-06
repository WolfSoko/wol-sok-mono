import { FEAT_LAZY_BACTERIA_GAME_ROUTES } from '@wolsok/feat-lazy-bac-game';
import { gameRoutes } from './game.routes';

describe('gameRoutes', () => {
  // The cloud's providers sit on this route only, so the app's other pages
  // (privacy, legal notice, /watch) load no game cloud; only the statistics,
  // with the player's saved consent, start Firebase Analytics on every page.
  it("holds the game's routes under one route that provides the game cloud", () => {
    expect(gameRoutes).toHaveLength(1);
    expect(gameRoutes[0].path).toBe('');
    expect(gameRoutes[0].children).toBe(FEAT_LAZY_BACTERIA_GAME_ROUTES);
    expect(gameRoutes[0].providers?.length).toBeGreaterThan(0);
  });
});
