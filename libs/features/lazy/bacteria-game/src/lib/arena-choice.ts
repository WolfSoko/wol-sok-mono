import {
  computed,
  effect,
  inject,
  Injectable,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { activeArena } from '@wolsok/feat-shared-bacteria-engine';
import type { RoomArena } from './net/net-message';
import { OnlineMatchService } from './net/online-match.service';
import { ProgressService } from './progress.service';
import { GameSettingsService } from './settings.service';
import type { MatchKind } from './state/match-rules';
import { GameStateStore, type OnlineSeat } from './state/game.states';

/**
 * A pick of an arena for one level: the level whose arena `levelId` is
 * drawn in, null for its own. It holds only while that level is set.
 */
export type ArenaPick = RoomArena;

/** What decides the arena the stage draws, see {@link drawnArena}. */
export interface ArenaChoiceState {
  /** How the next match is played - see `matchRules`. */
  kind: MatchKind;
  /** Whether matches against the computer leave the campaign's ladder. */
  freePlay: boolean;
  /** The level the setup holds - what a pick is made for. */
  setupLevelId: string;
  /** The level the next match plays - a ghost's or a run's may differ. */
  playedLevelId: string;
  /** This device's seat online, null offline. */
  online: OnlineSeat | null;
  /** This device's own pick - the host's, online. */
  pick: ArenaPick | null;
  /** What the host said it picked, at the guest. */
  heard: ArenaPick | null;
  /** Why each arena is still locked, by the id of its level. */
  locks: Readonly<Record<string, string>>;
}

/**
 * The arena the stage draws - null for the level's own (#3361). A
 * campaign match always draws the level's own; the guest of an online
 * match the host's pick for the room's level, earned there or not; any
 * other match this device's pick for the level it plays, once earned. The
 * daily level, endless runs and the training choose their level without
 * touching the one set, so the pick holds for all their matches.
 */
export function drawnArena(state: ArenaChoiceState): string | null {
  const { online } = state;
  if (online?.seat === 1) {
    return arenaFor(state.heard, online.levelId);
  }
  if (online === null && state.kind === 'vs-computer' && !state.freePlay) {
    return null;
  }
  return activeArena(
    arenaFor(state.pick, online?.levelId ?? pickedFor(state)),
    state.locks
  );
}

/** Kinds of match that choose their own levels and keep the pick for all. */
const LEVEL_RUNS: ReadonlySet<MatchKind> = new Set([
  'daily',
  'endless',
  'training',
]);

/** The level a pick must be made for to hold in the next match. */
function pickedFor(state: ArenaChoiceState): string {
  return LEVEL_RUNS.has(state.kind) ? state.setupLevelId : state.playedLevelId;
}

/** The arena of a pick made for `levelId`, null for any other level. */
function arenaFor(pick: ArenaPick | null, levelId: string): string | null {
  return pick !== null && pick.levelId === levelId ? pick.arena : null;
}

/**
 * The arena the next match is drawn in, picked on the new game's briefing
 * or, online, by the host in the room (#3361). Only the look and sound of
 * the stage: it never reaches the simulation, the replays or the lockstep.
 * Nothing is stored - a new visit starts on each level's own arena.
 *
 * Online, the host tells the guest its pick for the room's level (feature
 * `arena`), once connected and on every change; the guest draws what it
 * heard, and keeps it until the connection goes.
 */
@Injectable({ providedIn: 'root' })
export class ArenaChoice {
  private readonly store = inject(GameStateStore);
  private readonly settings = inject(GameSettingsService);
  private readonly progress = inject(ProgressService);
  private readonly online = inject(OnlineMatchService);

  private readonly hostWord = signal<ArenaPick | null>(null);

  /** The level a pick is made for: the room's online, else the one set. */
  private readonly levelId = computed(
    () => this.store.online()?.levelId ?? this.store.levelId()
  );

  /**
   * This device's pick for the level now. Another level starts over on its
   * own arena, also on the way back to one picked before.
   */
  private readonly own = linkedSignal<string, string | null>({
    source: this.levelId,
    computation: () => null,
  });
  /** The arena picked for the level now, null for its own - the select's. */
  public readonly picked = this.own.asReadonly();

  /** What the host said it picked, at the guest - null before. */
  public readonly heard = this.hostWord.asReadonly();

  /** The arena the stage draws, null for the level's own - see {@link drawnArena}. */
  public readonly drawn = computed(() =>
    drawnArena({
      kind: this.store.matchRules().kind,
      freePlay: this.settings.value('freePlay'),
      setupLevelId: this.store.levelId(),
      playedLevelId: this.store.boardLevel().id,
      online: this.store.online(),
      pick: { levelId: this.levelId(), arena: this.own() },
      heard: this.hostWord(),
      locks: this.progress.arenaLocks(),
    })
  );

  public constructor() {
    this.online.events$.subscribe((event) => {
      switch (event.type) {
        case 'arena':
          this.hostWord.set(event.arena);
          return;
        case 'connected':
        case 'ended':
          this.hostWord.set(null);
          return;
      }
    });
    // The host's word for the room's level, whenever it changes - and to
    // each guest that understands it once connected.
    effect(() => {
      if (
        this.online.lobby().role !== 'host' ||
        !this.online.peerHas('arena')
      ) {
        return;
      }
      // What the host draws itself: an arena it no longer has is not sent.
      const word: ArenaPick = {
        levelId: this.levelId(),
        arena: activeArena(this.picked(), this.progress.arenaLocks()),
      };
      untracked(() => this.online.sendArena(word));
    });
  }

  /** Picks the arena the level set is drawn in - null for its own. */
  public pick(arena: string | null): void {
    this.own.set(arena);
  }
}
