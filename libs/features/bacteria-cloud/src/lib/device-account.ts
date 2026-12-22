import { signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import type {
  DeleteOutcome,
  GameAccount,
  PlayerProfile,
  PlayerSwitch,
  SignInOutcome,
} from './game-account';

/** The device as the only player, when the game has no cloud to sign in to. */
export class DeviceAccount implements GameAccount {
  public readonly cloud = false;
  public readonly profile = signal<PlayerProfile | null>(null).asReadonly();
  /** Nobody owns a game without a project. */
  public readonly owner = signal(false).asReadonly();
  public readonly players: Observable<PlayerSwitch> = of({
    playerId: 'device',
    adoptsGuest: false,
  });

  public signIn(): Promise<SignInOutcome> {
    return Promise.resolve('failed');
  }

  public signInWithToken(): Promise<boolean> {
    return Promise.resolve(false);
  }

  public signOut(): Promise<void> {
    return Promise.resolve();
  }

  /** The device has no account to delete. */
  public deleteAccount(): Promise<DeleteOutcome> {
    return Promise.resolve('failed');
  }
}
