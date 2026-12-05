import {
  createEnvironmentInjector,
  EnvironmentInjector,
  type EnvironmentProviders,
  type Provider,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { I18nService } from '@wolsok/feat-lazy-bac-game';
import { GAME_TEXTS } from '@wolsok/feat-lazy-bac-game/testing';
import { entryRoutes } from './remote-entry/entry.routes';

describe('entryRoutes', () => {
  // Inside the shell only these routes are loaded, so they hand the game's
  // texts over themselves (#3342).
  it("hands the game's texts over", () => {
    TestBed.configureTestingModule({
      providers: [{ provide: GAME_TEXTS, useValue: null }],
    });
    const providers = entryRoutes[0].providers as (
      | Provider
      | EnvironmentProviders
    )[];

    createEnvironmentInjector(providers, TestBed.inject(EnvironmentInjector));

    expect(TestBed.inject(I18nService).t('settings.title')).toBe('Settings');
  });
});
