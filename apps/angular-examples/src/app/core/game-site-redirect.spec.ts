import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { GAME_SITE_URL } from '../game-site';
import {
  GAME_SITE_REDIRECT_ROUTE,
  gameSiteUrl,
  LEAVE_FOR_URL,
} from './game-site-redirect';

@Component({ template: 'home' })
class HomeComponent {}

describe('gameSiteUrl', () => {
  it.each([
    ['/bacteriaGame', `${GAME_SITE_URL}/`],
    ['/bacteriaGame/', `${GAME_SITE_URL}/`],
    ['/bacteriaGame/watch/abc', `${GAME_SITE_URL}/watch/abc`],
    ['/bacteriaGame?lang=de', `${GAME_SITE_URL}/?lang=de`],
    ['/bacteriaGame#friend=xyz', `${GAME_SITE_URL}/#friend=xyz`],
    [
      '/bacteriaGame/watch/abc?lang=de#ghost=g1',
      `${GAME_SITE_URL}/watch/abc?lang=de#ghost=g1`,
    ],
  ])('maps the shell URL %s to %s', (shellUrl, expected) => {
    expect(gameSiteUrl(shellUrl)).toBe(expected);
  });

  it('answers null for a shell URL outside the old game route', () => {
    expect(gameSiteUrl('/bacteriaGameX')).toBeNull();
    expect(gameSiteUrl('/home')).toBeNull();
  });
});

describe('GAME_SITE_REDIRECT_ROUTE', () => {
  const setup = async () => {
    const leaveFor = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'home', component: HomeComponent },
          GAME_SITE_REDIRECT_ROUTE,
        ]),
        { provide: LEAVE_FOR_URL, useValue: leaveFor },
      ],
    });
    const harness = await RouterTestingHarness.create('/home');
    return { harness, leaveFor, router: TestBed.inject(Router) };
  };

  it('leaves for the game site with path, query and fragment', async () => {
    const { harness, leaveFor, router } = await setup();

    await harness.navigateByUrl('/bacteriaGame/watch/abc?lang=de#friend=x');

    expect(leaveFor).toHaveBeenCalledTimes(1);
    expect(leaveFor).toHaveBeenCalledWith(
      `${GAME_SITE_URL}/watch/abc?lang=de#friend=x`
    );
    expect(router.url).toBe('/home');
  });

  it('leaves for the game site from the bare old route', async () => {
    const { harness, leaveFor } = await setup();

    await harness.navigateByUrl('/bacteriaGame');

    expect(leaveFor).toHaveBeenCalledWith(`${GAME_SITE_URL}/`);
  });

  it('leaves for the site start page from an old URL the mapping does not take', async () => {
    const { harness, leaveFor } = await setup();

    await harness.navigateByUrl('/bacteriaGame;x=1');

    expect(leaveFor).toHaveBeenCalledWith(`${GAME_SITE_URL}/`);
  });

  it('does not match other routes', async () => {
    const { harness, leaveFor, router } = await setup();

    await expect(harness.navigateByUrl('/bacteriaGameX')).rejects.toThrow();

    expect(leaveFor).not.toHaveBeenCalled();
    expect(router.url).toBe('/home');
  });
});
