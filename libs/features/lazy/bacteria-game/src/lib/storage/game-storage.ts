import { inject, Injectable } from '@angular/core';
import { GameCloud } from './game-cloud';
import { StoredValues } from './stored-values';

/**
 * Where the game keeps what it remembers between visits, value by key: the
 * player's progress. It answers for whoever plays (`GameAccount`) - from the
 * Firebase project once `provideGameCloud` names one, else from the
 * browser's local storage. A spec provides another class for this one:
 * `{ provide: GameStorage, useValue: new LateGameStorage() }`.
 *
 * Every backend may answer late, so the services keep their state in
 * signals and never wait on storage. Values are plain JSON - what
 * `JSON.stringify` keeps - so every backend can store them. A backend that fails - no network, a
 * browser that refuses storage - reads as nothing stored and lets a write go,
 * so the value lasts for this visit only. None of the calls throws or errors.
 */
@Injectable({
  providedIn: 'root',
  useFactory: () => inject(GameCloud).storage(),
})
export abstract class GameStorage extends StoredValues {}
