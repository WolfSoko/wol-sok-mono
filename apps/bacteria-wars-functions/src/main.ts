/**
 * The Cloud Functions of Bacteria Wars (ADR 0011, 0012), codebase
 * `bacteria` in `firebase.bacteria-game-remote.json`: every export here is
 * a deployed function, and `--force` deletes one that is gone. Triggers are
 * idempotent - a transaction or a `create()` checks the state first - and
 * run with retries off, but `acceptReplay`, `rankReplay` (a stored replay
 * it fails to rank would never count), `rebuildTop` and the friend lists'
 * mirrors.
 *
 * The triggers live per domain in `triggers/`, on what `runtime.ts` shares
 * between them. `setup.ts` sets the app up and must stay the first import,
 * so it runs before the first function is defined.
 */
import './setup';

export * from './triggers/admin';
export * from './triggers/boards';
export * from './triggers/erasure';
export * from './triggers/gallery';
export * from './triggers/play-games';
export * from './triggers/relay';
export * from './triggers/replays';
export * from './triggers/site';
export * from './triggers/social';
