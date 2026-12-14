import { Injectable } from '@angular/core';
import type { FirebaseConnection } from './firebase-connection';

/**
 * The Firebase project `provideGameCloud` connected, which `GameCloud`
 * builds the game's backends on. Its own service, free of those backends,
 * so the chunk with the Firebase SDK, where `provideGameCloud` lands, imports
 * none of the engine and keeps its name when the engine changes (#3427).
 */
@Injectable({ providedIn: 'root' })
export class CloudConnection {
  private connection: FirebaseConnection | null = null;
  /** Whether a backend was built on it - a project comes too late then. */
  private taken = false;

  /**
   * Uses the project connected to, none for this device only. The same
   * project provided again (the admin area beside the game) is the same
   * connection: `provideFirebase` reuses its instances.
   */
  public use(connection: FirebaseConnection | null): void {
    if (this.taken && connection?.db !== this.connection?.db) {
      console.error(
        'The game cloud was set up after the game started - staying on this device.'
      );
      return;
    }
    this.connection = connection;
  }

  /** The connection to build on, which no later project replaces. */
  public take(): FirebaseConnection | null {
    this.taken = true;
    return this.connection;
  }

  /** The connection, without building on it - null without one. */
  public current(): FirebaseConnection | null {
    return this.connection;
  }
}
