import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RayState, WalkStep } from '@wolsok/feat-shared-bvh-lab';
import { cameraBetween, CameraFlight } from './camera-flight';
import { RayPlayer, REDUCED_MOTION } from './ray-player';

const rayWith = (steps: number, pick = {}): RayState =>
  ({
    pick,
    complete: true,
    walks: { a: new Array<WalkStep>(steps).fill({} as WalkStep), b: null },
  }) as unknown as RayState;

describe('RayPlayer', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const setUp = (reducedMotion = false) => {
    TestBed.configureTestingModule({
      providers: [
        RayPlayer,
        { provide: REDUCED_MOTION, useValue: reducedMotion },
      ],
    });
    const player = TestBed.inject(RayPlayer);
    const settle = () => TestBed.inject(ApplicationRef).tick();
    return { player, settle };
  };

  it('never plays by itself', () => {
    const { player, settle } = setUp();
    player.receive(rayWith(5));
    settle();
    jest.advanceTimersByTime(5000);
    expect(player.position()).toBe(0);
  });

  it('plays to the end and stops there, and starts over from it', () => {
    const { player, settle } = setUp();
    player.receive(rayWith(4));
    player.stepsPerSecond.set(8);
    player.togglePlay();
    settle();
    jest.advanceTimersByTime(250);
    expect(player.position()).toBe(2);
    jest.advanceTimersByTime(5000);
    expect(player.position()).toBe(4);
    expect(player.playing()).toBe(false);
    player.togglePlay();
    expect(player.position()).toBe(0);
  });

  it('stops playing when a step is chosen by hand', () => {
    const { player, settle } = setUp();
    player.receive(rayWith(9));
    player.togglePlay();
    player.goTo(3);
    settle();
    jest.advanceTimersByTime(5000);
    expect(player.position()).toBe(3);
  });

  it('starts over with another ray, and keeps its place with another tree', () => {
    const { player } = setUp();
    const pick = {};
    player.receive(rayWith(9, pick));
    player.goTo(7);
    player.receive(rayWith(5, pick));
    expect(player.position()).toBe(5);
    player.receive(rayWith(5));
    expect(player.position()).toBe(0);
  });

  it('goes on playing where it was once another tree is recorded', () => {
    const { player, settle } = setUp();
    const pick = {};
    player.receive(rayWith(30, pick));
    player.goTo(20);
    player.togglePlay();
    settle();
    player.receive({
      ...rayWith(0, pick),
      complete: false,
      walks: { a: null, b: null },
    } as RayState);
    jest.advanceTimersByTime(2000);
    expect(player.position()).toBe(20);
    player.receive(rayWith(500, pick));
    jest.advanceTimersByTime(1000);
    expect(player.playing()).toBe(true);
    expect(player.position()).toBeGreaterThan(20);
  });

  it('keeps its place while only the longer of two walks is recorded again', () => {
    const { player } = setUp();
    const pick = {};
    const short = rayWith(27, pick).walks.a;
    const both = (steps: number): RayState => ({
      ...rayWith(steps, pick),
      walks: { a: rayWith(steps, pick).walks.a, b: short },
    });
    player.receive(both(580));
    player.goTo(576);
    player.receive({
      ...both(0),
      complete: false,
      walks: { a: null, b: short },
    });
    expect(player.position()).toBe(576);
    player.receive(both(600));
    expect(player.position()).toBe(576);
    player.receive(both(228));
    expect(player.position()).toBe(228);
  });

  it('comes close again with the next ray after a move by hand', () => {
    const { player } = setUp();
    player.receive(rayWith(5));
    player.release();
    expect(player.stayClose()).toBe(false);
    player.receive(rayWith(5));
    expect(player.stayClose()).toBe(true);
    player.followClosely(false);
    player.receive(rayWith(5));
    expect(player.stayClose()).toBe(false);
  });

  it('does not come close to the boxes by itself when less motion is wanted', () => {
    expect(setUp(true).player.stayClose()).toBe(false);
    TestBed.resetTestingModule();
    expect(setUp(false).player.stayClose()).toBe(true);
  });
});

describe('the flight of the camera', () => {
  const from = { target: [0, 0, 0], yaw: 3, pitch: 0, distance: 8 } as const;
  const to = { target: [2, 4, 6], yaw: -3, pitch: 1, distance: 2 } as const;

  it('turns the shorter way around', () => {
    const middle = cameraBetween(from, to, 0.5);
    expect(Math.abs(Math.cos(middle.yaw) + 1)).toBeLessThan(0.02);
    expect(middle.target).toEqual([1, 2, 3]);
    expect(middle.distance).toBeCloseTo(4);
  });

  it('is there at once when less motion is wanted', () => {
    const move = jest.fn();
    new CameraFlight(() => from, move, true).to(to);
    expect(move.mock.calls).toEqual([[to]]);
  });

  it('ends exactly at a goal that moved on meanwhile', async () => {
    let camera: Parameters<CameraFlight['to']>[0] = from;
    let moves = 0;
    const flight = new CameraFlight(
      () => camera,
      (next) => {
        camera = next;
        moves++;
      },
      false
    );
    flight.to({ ...to, distance: 5 });
    await new Promise((resolve) => setTimeout(resolve, 80));
    flight.to(to);
    await new Promise((resolve) => setTimeout(resolve, 1800));
    expect(camera).toBe(to);
    expect(moves).toBeGreaterThan(5);
  });
});
