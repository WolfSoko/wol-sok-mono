import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PlayInProgress } from './play-in-progress';

describe('PlayInProgress', () => {
  let play: PlayInProgress;

  beforeEach(() => {
    play = TestBed.inject(PlayInProgress);
  });

  /** A part of the game that holds while `on` says so, until destroyed. */
  function holder(on: () => boolean): EnvironmentInjector {
    const injector = createEnvironmentInjector(
      [],
      TestBed.inject(EnvironmentInjector)
    );
    runInInjectionContext(injector, () => play.holdWhile(on));
    TestBed.tick();
    return injector;
  }

  it('is not active while nothing holds it', () => {
    expect(play.active()).toBe(false);
  });

  it('holds while the holder says so', () => {
    const running = signal(false);
    holder(running);
    expect(play.active()).toBe(false);

    running.set(true);
    TestBed.tick();
    expect(play.active()).toBe(true);

    running.set(false);
    TestBed.tick();
    expect(play.active()).toBe(false);
  });

  it('stays active until every holder let go', () => {
    const match = signal(true);
    const replay = signal(true);
    holder(match);
    holder(replay);

    match.set(false);
    TestBed.tick();
    expect(play.active()).toBe(true);

    replay.set(false);
    TestBed.tick();
    expect(play.active()).toBe(false);
  });

  it('lets go once the holder is destroyed', () => {
    const viewer = holder(() => true);
    expect(play.active()).toBe(true);

    viewer.destroy();
    expect(play.active()).toBe(false);
  });

  it('is held only in an injection context', () => {
    expect(() => play.holdWhile(() => true)).toThrow();
  });
});
