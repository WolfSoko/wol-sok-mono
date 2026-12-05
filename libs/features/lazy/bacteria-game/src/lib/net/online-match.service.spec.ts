import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  provideRecordingAnalytics,
  RecordingAnalytics,
} from '@wolsok/shared-analytics/testing';
import type { Ruleset } from '@wolsok/feat-shared-bacteria-engine';
import { FakeGameAccount } from '../../testing/fake-game-account';
import { FakeGameRooms } from '../../testing/fake-game-rooms';
import {
  flush,
  pairedTransport,
  type PairedTransport,
} from '../../testing/paired-transport';
import { PlayerService } from '../state/player.service';
import { GameAccount } from '../storage/game-account';
import type { RelayServer } from '../storage/game-relay';
import { provideFakeGameCloud } from '../../testing/fake-game-cloud';
import type { OnlineSetup, OnlineStart } from './net-message';
import { NET_VERSION } from './net-message';
import {
  OnlineEvent,
  OnlineMatchService,
  PEER_TRANSPORT,
} from './online-match.service';

const SETUP: OnlineSetup = {
  levelId: 'petri-dish',
  colors: ['orange', 'blue'],
};
const START: OnlineStart = { ...SETUP, seed: 42, ruleset: 'cpu' };

/** One device's online match and what it told its game. */
interface Device {
  online: OnlineMatchService;
  events: OnlineEvent[];
}

describe('OnlineMatchService between two devices', () => {
  let rooms: FakeGameRooms;
  /** What the relay hands out - none unless a spec sets it. */
  let relayServers: RelayServer[];
  /** Holds the relay's answer back while set, for a spec to release. */
  let relayHeld: Promise<void> | null;
  let transport: PairedTransport;
  let analytics: RecordingAnalytics;
  /** Each device's injector, destroyed after the test. */
  let injectors: EnvironmentInjector[];

  beforeEach(() => {
    rooms = new FakeGameRooms();
    relayServers = [];
    relayHeld = null;
    transport = pairedTransport();
    analytics = new RecordingAnalytics();
    injectors = [];
    TestBed.configureTestingModule({
      providers: [
        provideRecordingAnalytics(analytics),
        provideFakeGameCloud({
          rooms,
          relay: {
            servers: async () => {
              await relayHeld;
              return relayServers;
            },
          },
        }),
        { provide: PEER_TRANSPORT, useValue: transport },
      ],
    });
  });

  afterEach(() => injectors.forEach((injector) => injector.destroy()));

  function device(uid: string, offers: readonly Ruleset[] = ['cpu']): Device {
    const injector = createEnvironmentInjector(
      [
        OnlineMatchService,
        { provide: GameAccount, useValue: new FakeGameAccount(uid) },
        { provide: PlayerService, useValue: { rulesetOffers: () => offers } },
      ],
      TestBed.inject(EnvironmentInjector)
    );
    injectors.push(injector);
    const online = injector.get(OnlineMatchService);
    const events: OnlineEvent[] = [];
    online.events$.subscribe((event) => events.push(event));
    return { online, events };
  }

  /** A device that opened a room and waits in it, with the room's code. */
  async function waitingHost(
    uid: string,
    offers?: readonly Ruleset[]
  ): Promise<{ host: Device; hosting: Promise<void>; code: string }> {
    const host = device(uid, offers);
    const hosting = host.online.host();
    await flush();
    return { host, hosting, code: host.online.lobby().code ?? '' };
  }

  /** Ada hosts, Bob joins with her code; both said hello. */
  async function connected(
    offers: { host?: readonly Ruleset[]; guest?: readonly Ruleset[] } = {}
  ): Promise<{ host: Device; guest: Device; code: string }> {
    const { host, hosting, code } = await waitingHost('ada', offers.host);
    const guest = device('bob', offers.guest);
    await guest.online.join(code);
    await hosting;
    await flush();
    return { host, guest, code };
  }

  describe('connecting', () => {
    it('waits in a room under a code until a guest joins', async () => {
      const host = device('ada');
      const codes: string[] = [];

      void host.online.host({ onCode: (code) => codes.push(code) });
      await flush();

      expect(host.online.lobby()).toEqual(
        expect.objectContaining({ phase: 'waiting', role: 'host' })
      );
      expect(codes).toEqual([host.online.lobby().code]);
    });

    it('greets each other and gives each device its seat', async () => {
      const { host, guest } = await connected();

      expect(host.online.lobby().phase).toBe('connected');
      expect(guest.online.lobby().phase).toBe('connected');
      expect(host.events).toEqual([
        { type: 'connected', seat: 0, auto: false },
      ]);
      expect(guest.events).toEqual([
        { type: 'connected', seat: 1, auto: false },
      ]);
      expect(host.online.peer()).toBe('bob');
      expect(guest.online.peer()).toBe('ada');
    });

    it.each(['direct', 'relay'] as const)(
      'reports the link and its route on both devices (%s)',
      async (route) => {
        transport.routeAs(route);

        await connected();

        expect(analytics.tracked('online_connected')).toEqual([
          { role: 'guest', matchmade: false, route },
          { role: 'host', matchmade: false, route },
        ]);
      }
    );

    it('reports the route of a link that closed before its statistics came', async () => {
      let release: (route: 'relay') => void = () => undefined;
      transport.routeAs(new Promise((resolve) => (release = resolve)));
      const { guest } = await connected();

      guest.online.leave();
      await flush();
      expect(analytics.tracked('online_connected')).toEqual([]);

      release('relay');
      await flush();
      expect(analytics.tracked('online_connected')).toEqual([
        { role: 'guest', matchmade: false, route: 'relay' },
        { role: 'host', matchmade: false, route: 'relay' },
      ]);
    });

    it('hands both devices the relay for their offer and answer', async () => {
      const relay = {
        urls: ['turn:turn.cloudflare.com:3478?transport=udp'],
        username: 'user',
        credential: 'secret',
      };
      relayServers = [relay];

      const { host } = await connected();

      expect(host.online.lobby().phase).toBe('connected');
      expect(transport.relays).toEqual([
        { side: 'host', relay: [relay] },
        { side: 'guest', relay: [relay] },
      ]);
    });

    it('builds no connection for a host who left while the relay was read', async () => {
      let release: () => void = () => undefined;
      relayHeld = new Promise((resolve) => (release = resolve));
      const host = device('ada');

      const hosting = host.online.host();
      host.online.leave();
      release();
      await hosting;

      expect(transport.relays).toEqual([]);
      expect(host.online.lobby().phase).toBe('idle');
    });

    it('connects without a relay when it has no credentials', async () => {
      const { host } = await connected();

      expect(host.online.lobby().phase).toBe('connected');
      expect(transport.relays).toEqual([
        { side: 'host', relay: [] },
        { side: 'guest', relay: [] },
      ]);
    });

    it('takes the room for its stub once the guest connected, never deleting it', async () => {
      const { host, code } = await connected();

      expect(rooms.state(code)).toBe('taken');

      // Leaving afterwards leaves the stub to its TTL.
      host.online.leave();
      expect(rooms.state(code)).toBe('taken');
    });

    it('plays on when the stub cannot be written', async () => {
      const warn = jest
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined);
      rooms.takeFails = new Error('offline');

      const { host } = await connected();

      expect(host.online.lobby()).toEqual(
        expect.objectContaining({ phase: 'connected', notice: null })
      );
      expect(warn).toHaveBeenCalledWith(
        'The room could not be taken',
        expect.any(Error)
      );
      warn.mockRestore();
    });

    it('deletes a room nobody joined when the host leaves', async () => {
      const { host, code } = await waitingHost('ada');

      host.online.leave();

      expect(rooms.state(code)).toBe('closed');
    });

    it.each(['ice_failed', 'timeout'] as const)(
      'tells a guest the host cannot be reached when the link fails (%s)',
      async (kind) => {
        const { code } = await waitingHost('ada');
        const guest = device('bob');
        transport.failNextGuest(kind);

        await guest.online.join(code);

        expect(guest.online.lobby().notice).toEqual({
          key: 'online.notices.unreachable',
        });
        expect(analytics.tracked('online_ended')).toContainEqual({
          reason: 'lost',
          notice: 'online.notices.unreachable',
          failure: kind,
        });
      }
    );

    it('tells the host too when the guest cannot be reached', async () => {
      const { host, hosting, code } = await waitingHost('ada');
      transport.failNextGuest('ice_failed');

      await device('bob').online.join(code);
      await hosting;

      expect(host.online.lobby().notice).toEqual({
        key: 'online.notices.unreachable',
      });
    });

    it('tells a guest of any other failure as before', async () => {
      const { code } = await waitingHost('ada');
      const guest = device('bob');
      transport.failNextGuest(null);

      await guest.online.join(code);

      expect(guest.online.lobby().notice).toEqual({
        key: 'online.notices.failed',
      });
      expect(analytics.tracked('online_ended')).toContainEqual({
        reason: 'lost',
        notice: 'online.notices.failed',
        failure: 'none',
      });
    });

    it('tells a guest when no room has the code', async () => {
      const guest = device('bob');

      await guest.online.join('ZZZZZZ');

      expect(guest.online.lobby().notice).toEqual({
        key: 'online.notices.noRoom',
      });
    });
  });

  describe('the setup', () => {
    it("brings the host's setup to the guest", async () => {
      const { host, guest } = await connected();

      host.online.share(SETUP);
      await flush();

      expect(guest.events).toContainEqual({ type: 'setup', setup: SETUP });
    });

    it("brings the guest's colours to the host", async () => {
      const { host, guest } = await connected();

      guest.online.offerColors(['green', 'pink']);
      await flush();

      expect(host.events).toContainEqual({
        type: 'colors',
        colors: ['green', 'pink'],
      });
    });

    it('sends neither the other way round', async () => {
      const { host, guest } = await connected();

      guest.online.share(SETUP);
      host.online.offerColors(['green', 'pink']);
      await flush();

      expect(host.events.map(({ type }) => type)).toEqual(['connected']);
      expect(guest.events.map(({ type }) => type)).toEqual(['connected']);
    });
  });

  describe('the room', () => {
    /** A host of an older release, playing the protocol by hand. */
    async function oldHost(): Promise<{ guest: Device; heard: unknown[] }> {
      const { link, offer } = await transport.offer({
        servers: [],
        fresh: async () => [],
      });
      const room = await rooms.open(offer);
      const guest = device('bob');
      const joining = guest.online.join(room.code);
      await link.accept(await room.answer);
      await link.opened;
      const heard: unknown[] = [];
      link.messages$.subscribe((data) => heard.push(JSON.parse(data)));
      link.send(
        JSON.stringify({ k: 'hello', v: NET_VERSION, id: 'eve', r: ['cpu'] })
      );
      await joining;
      await flush();
      return { guest, heard };
    }

    it('names the room feature on both devices', async () => {
      const { host, guest } = await connected();

      expect(host.online.peerFeatures()).toEqual(['room', 'arena']);
      expect(guest.online.peerFeatures()).toEqual(['room', 'arena']);
    });

    it("brings the guest's wish and ready to the host", async () => {
      const { host, guest } = await connected();

      guest.online.sendRoom({ wish: 'corridors', readyFor: 'petri-dish' });
      await flush();

      expect(host.events).toContainEqual({
        type: 'room',
        room: { wish: 'corridors', readyFor: 'petri-dish' },
      });
    });

    it('sends nothing from the host', async () => {
      const { host, guest } = await connected();

      host.online.sendRoom({ wish: 'corridors', readyFor: 'petri-dish' });
      await flush();

      expect(host.events.map(({ type }) => type)).toEqual(['connected']);
      expect(guest.events.map(({ type }) => type)).toEqual(['connected']);
    });

    it('plays an older host, which names no features, and sends it no room', async () => {
      const { guest, heard } = await oldHost();

      expect(guest.online.lobby().phase).toBe('connected');
      expect(guest.online.peerFeatures()).toEqual([]);
      guest.online.sendRoom({ wish: 'corridors', readyFor: 'petri-dish' });
      await flush();
      expect(heard).not.toContainEqual(expect.objectContaining({ k: 'room' }));
    });

    it('forgets the features with the connection', async () => {
      const { host, guest } = await connected();

      guest.online.leave();
      await flush();

      expect(host.online.peerFeatures()).toEqual([]);
      expect(guest.online.peerFeatures()).toEqual([]);
    });
  });

  describe("the host's arena", () => {
    /** A guest of an older release, playing the protocol by hand. */
    async function oldGuest(): Promise<{ host: Device; heard: unknown[] }> {
      const { host, hosting, code } = await waitingHost('ada');
      const room = await rooms.join(code);
      const { link, answer } = await transport.answer(room?.offer ?? '', {
        servers: [],
        fresh: async () => [],
      });
      const heard: unknown[] = [];
      link.messages$.subscribe((data) => heard.push(JSON.parse(data)));
      await room?.answer(answer);
      await link.opened;
      link.send(
        JSON.stringify({ k: 'hello', v: NET_VERSION, id: 'eve', r: ['cpu'] })
      );
      await hosting;
      await flush();
      return { host, heard };
    }

    it('brings the arena the host picked to the guest', async () => {
      const { host, guest } = await connected();

      host.online.sendArena({ levelId: 'petri-dish', arena: 'hourglass' });
      await flush();

      expect(guest.events).toContainEqual({
        type: 'arena',
        arena: { levelId: 'petri-dish', arena: 'hourglass' },
      });
    });

    it('sends nothing from the guest', async () => {
      const { host, guest } = await connected();

      guest.online.sendArena({ levelId: 'petri-dish', arena: 'hourglass' });
      await flush();

      expect(host.events.map(({ type }) => type)).toEqual(['connected']);
    });

    it('plays an older guest, which names no features, and sends it no arena', async () => {
      const { host, heard } = await oldGuest();

      expect(host.online.lobby().phase).toBe('connected');
      expect(host.online.peerFeatures()).toEqual([]);
      host.online.sendArena({ levelId: 'petri-dish', arena: 'hourglass' });
      await flush();
      expect(heard).toContainEqual(expect.objectContaining({ k: 'hello' }));
      expect(heard).not.toContainEqual(expect.objectContaining({ k: 'arena' }));
    });
  });

  describe('a match', () => {
    it('starts on both devices, numbered for the room', async () => {
      const { host, guest, code } = await connected();

      const lockstep = host.online.startMatch(START);
      await flush();

      expect(lockstep?.localSeat).toBe(0);
      expect(guest.events).toContainEqual({ type: 'start', start: START });
      const taken = guest.online.takeStart();
      expect(taken?.start).toEqual(START);
      expect(taken?.lockstep.localSeat).toBe(1);
      expect(guest.online.takeStart()).toBeNull();
      expect(host.online.matchRef()).toEqual({ roomCode: code, n: 1 });
      expect(guest.online.matchRef()).toEqual({ roomCode: code, n: 1 });
    });

    it('is only started by the host, once connected', async () => {
      const lonely = device('ada');
      expect(lonely.online.startMatch(START)).toBeNull();

      const { guest } = await connected();
      expect(guest.online.startMatch(START)).toBeNull();
    });

    it('plays the inputs and checksums of both seats in lockstep', async () => {
      const { host, guest } = await connected();
      const hostSteps = host.online.startMatch(START);
      await flush();
      const guestSteps = guest.online.takeStart()?.lockstep;
      if (hostSteps === null || guestSteps === undefined) {
        throw new Error('The match did not start.');
      }
      const due = hostSteps.delay;

      hostSteps.putLocal(0, { x: 1, y: 0 }, null, false);
      await flush();
      expect(guestSteps.ready(due)).toBe(false);

      guestSteps.putLocal(0, { x: 0, y: 1 }, null, true);
      await flush();
      expect(hostSteps.ready(due)).toBe(true);
      expect(guestSteps.ready(due)).toBe(true);

      hostSteps.ticked(60, []);
      guestSteps.ticked(60, []);
      await flush();
      expect(hostSteps.desynced).toBe(false);
      expect(guestSteps.desynced).toBe(false);
    });

    it('agrees on gpu-int only when both devices offer it', async () => {
      const both = await connected({
        host: ['cpu', 'gpu-int'],
        guest: ['cpu', 'gpu-int'],
      });
      expect(both.host.online.agreedRuleset()).toBe('gpu-int');
      expect(both.guest.online.agreedRuleset()).toBe('gpu-int');

      const one = await connected({ host: ['cpu', 'gpu-int'] });
      expect(one.host.online.agreedRuleset()).toBe('cpu');
    });

    it('ends when the host starts on a ruleset the guest did not offer', async () => {
      const { host, guest } = await connected();

      host.online.startMatch({ ...START, ruleset: 'gpu-int' });
      await flush();

      expect(guest.online.lobby().notice).toEqual({
        key: 'online.notices.otherVersion',
      });
      expect(guest.events).toContainEqual({ type: 'ended', reason: 'lost' });
    });
  });

  describe('ending', () => {
    it('tells the other device when one leaves', async () => {
      const { host, guest } = await connected();

      guest.online.leave();
      await flush();

      expect(host.online.lobby()).toEqual(
        expect.objectContaining({
          phase: 'idle',
          notice: { key: 'online.notices.opponentLeft' },
        })
      );
      expect(host.events).toContainEqual({ type: 'ended', reason: 'left' });
      expect(guest.events).toContainEqual({ type: 'ended', reason: 'left' });
    });

    it('tells the player when the connection is lost', async () => {
      const { host } = await connected();

      transport.lastGuest?.close();
      await flush();

      expect(host.online.lobby().notice).toEqual({
        key: 'online.notices.lost',
      });
      expect(host.events).toContainEqual({ type: 'ended', reason: 'lost' });
    });

    it('ends with a device of another version', async () => {
      const { host, code } = await waitingHost('ada');
      // A guest of another version, playing the protocol by hand.
      const room = await rooms.join(code);
      if (room === null) {
        throw new Error('The room is gone.');
      }
      const { link, answer } = await transport.answer(room.offer, {
        servers: [],
        fresh: async () => [],
      });
      await room.answer(answer);
      await link.opened;
      link.send(
        JSON.stringify({
          k: 'hello',
          v: `${NET_VERSION}-old`,
          id: 'eve',
          r: ['cpu'],
        })
      );
      await flush();

      expect(host.online.lobby().notice).toEqual({
        key: 'online.notices.otherVersion',
      });
    });
  });
});
