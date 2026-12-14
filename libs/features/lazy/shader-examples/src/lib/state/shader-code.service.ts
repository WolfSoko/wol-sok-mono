import { inject, Injectable } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ACCOUNT } from '@wolsok/feat-api-account';
import { uuid } from '@wolsok/utils-math';
import { combineLatest, firstValueFrom, Observable, of } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  map,
  switchMap,
} from 'rxjs/operators';
import { ShaderCodeDataService } from '../data-access/shader-code-data.service';
import { fromDefault, mergeShaders } from '../domain/merge-shaders';
import { NEW_SHADER_CODE } from '../domain/new-shader';
import {
  recordStep,
  ShaderSteps,
  stepBack,
  stepForward,
} from '../domain/shader-steps';
import {
  isOwnShader,
  MAX_DESCRIPTION_LENGTH,
  SavedShader,
  savedShaderId,
  ShaderCode,
} from '../model/shader-code.model';
import { ShaderCodeQuery } from './shader-code.query';
import { ShaderCodeStore } from './shader-code.store';

const SAVE_FAILED = 'Could not save the shader. Please try again.';
const LOAD_FAILED = 'Could not load your saved shaders.';
const SNACK_BAR_MS = 6000;

/**
 * The shown shaders and what a visitor does with them. Edits, steps and
 * resets work in the tab for everyone; with a signed-in account (where an
 * app provides `ACCOUNT`) they are saved, and shaders can be created,
 * copied and deleted.
 */
@Injectable({
  providedIn: 'root',
})
export class ShaderCodeService {
  private readonly store = inject(ShaderCodeStore);
  private readonly query = inject(ShaderCodeQuery);
  private readonly data = inject(ShaderCodeDataService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly account = inject(ACCOUNT, { optional: true });

  /** Whether this app offers saving at all (a sign-in exists). */
  public readonly canSave = this.account !== null;

  private readonly uid$: Observable<string | null> = this.account
    ? toObservable(this.account.uid)
    : of(null);

  /** Keeps the store on the defaults and, while signed in, the user's own. */
  public get(): void {
    this.uid$
      .pipe(
        distinctUntilChanged(),
        switchMap((uid) => this.shownShaders(uid))
      )
      .subscribe((shaders) => this.store.set(shaders));
  }

  public edit(shader: ShaderCode, code: string): Promise<void> {
    const current = this.current(shader);
    return this.show(current, recordStep(current, code));
  }

  public stepBack(shader: ShaderCode): Promise<void> {
    const current = this.current(shader);
    return this.show(current, stepBack(current));
  }

  public stepForward(shader: ShaderCode): Promise<void> {
    const current = this.current(shader);
    return this.show(current, stepForward(current));
  }

  /** Shows a changed default as bundled again and deletes its saved change. */
  public async reset(shader: ShaderCode): Promise<void> {
    const defaults = await firstValueFrom(this.data.streamDefaults());
    const bundled = defaults.find(({ id }) => id === shader.defaultId);
    if (!bundled) {
      return;
    }
    this.store.update(shader.id, fromDefault(bundled));
    const uid = this.uid();
    if (uid && shader.changed) {
      await this.guarded(this.data.remove(uid, savedShaderId(shader)));
    }
  }

  /** Resolves `true` once a new shader was saved. */
  public create(): Promise<boolean> {
    const count = this.query.getAll().filter(isOwnShader).length;
    return this.saveOwn(`New shader ${count + 1}`, NEW_SHADER_CODE);
  }

  public copy(shader: ShaderCode): Promise<boolean> {
    return this.saveOwn(
      `Copy of ${shader.description}`,
      this.current(shader).code
    );
  }

  /** Deletes a user's own shader; defaults can only be reset. */
  public async remove(shader: ShaderCode): Promise<void> {
    const uid = this.uid();
    if (!isOwnShader(shader) || !uid) {
      return;
    }
    await this.guarded(this.data.remove(uid, shader.id));
  }

  private shownShaders(uid: string | null): Observable<ShaderCode[]> {
    const saved$ = uid ? this.savedOrNone(uid) : of([]);
    return combineLatest([this.data.streamDefaults(), saved$]).pipe(
      map(([defaults, saved]) => mergeShaders(defaults, saved))
    );
  }

  /**
   * The user's saved shaders; a failed listener (say, refused after
   * sign-out) ends only itself, and the defaults stay shown.
   */
  private savedOrNone(uid: string): Observable<SavedShader[]> {
    return this.data.streamSaved(uid).pipe(
      catchError((error: unknown) => {
        this.report(LOAD_FAILED, error);
        return of([]);
      })
    );
  }

  /**
   * Shows `next` and saves it: a new step writes the shader, a step back
   * or forward only which step is shown.
   */
  private async show(shader: ShaderCode, next: ShaderSteps): Promise<void> {
    const recorded = next.steps !== shader.steps;
    if (!recorded && next.step === shader.step) {
      return;
    }
    const shown: ShaderCode = {
      ...shader,
      ...next,
      code: next.steps[next.step],
      changed: shader.changed || recorded,
    };
    this.store.update(shader.id, shown);
    const uid = this.uid();
    if (!uid) {
      return;
    }
    await this.guarded(
      recorded
        ? this.data.save(uid, this.toSaved(shown))
        : this.data.saveStep(uid, savedShaderId(shown), shown.step)
    );
  }

  private async saveOwn(description: string, code: string): Promise<boolean> {
    const uid = this.uid();
    if (!uid) {
      await this.account?.signIn();
      return false;
    }
    const shader: ShaderCode = {
      id: uuid(),
      description: description.slice(0, MAX_DESCRIPTION_LENGTH),
      code,
      steps: [code],
      step: 0,
      defaultId: null,
      changed: true,
      createdAt: 0,
    };
    return this.guarded(this.data.save(uid, this.toSaved(shader)));
  }

  private toSaved(shader: ShaderCode): SavedShader {
    const now = Date.now();
    return {
      id: savedShaderId(shader),
      description: shader.description,
      steps: shader.steps,
      step: shader.step,
      defaultId: shader.defaultId,
      createdAt: shader.createdAt || now,
      updatedAt: now,
    };
  }

  /** The store's latest state of a shader the template may hold stale. */
  private current(shader: ShaderCode): ShaderCode {
    return this.query.getEntity(shader.id) ?? shader;
  }

  private uid(): string | null {
    return this.account?.uid() ?? null;
  }

  /** Resolves `false` and tells the visitor when the write failed. */
  private async guarded(write: Promise<void>): Promise<boolean> {
    try {
      await write;
      return true;
    } catch (error) {
      this.report(SAVE_FAILED, error);
      return false;
    }
  }

  private report(message: string, error: unknown): void {
    console.error(message, error);
    this.snackBar.open(message, undefined, { duration: SNACK_BAR_MS });
  }
}
