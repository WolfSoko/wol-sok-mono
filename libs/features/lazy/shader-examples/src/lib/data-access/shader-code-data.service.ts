import { inject, Injectable } from '@angular/core';
import { DatabaseService, Repo } from '@wolsok/shared-data-access';
import { Observable } from 'rxjs';
import { shareReplay } from 'rxjs/operators';
import { DefaultShader, SavedShader } from '../model/shader-code.model';

const SHADER_EXAMPLES_PATH = '/angularExamples/shaderExamples';
export const DEFAULT_SHADERS_PATH = `${SHADER_EXAMPLES_PATH}/defaultShaders`;

/** Where a signed-in user's shaders live (`firestore.rules` of the shell). */
export function savedShadersPath(uid: string): string {
  return `${SHADER_EXAMPLES_PATH}/users/${uid}/shaders`;
}

/** Reads the bundled example shaders and a signed-in user's own. */
@Injectable({ providedIn: 'root' })
export class ShaderCodeDataService {
  private readonly db = inject(DatabaseService);

  private defaults?: Observable<DefaultShader[]>;

  public streamDefaults(): Observable<DefaultShader[]> {
    this.defaults ??= this.db
      .createRepo<DefaultShader>(DEFAULT_SHADERS_PATH)
      .data$()
      .pipe(shareReplay(1));
    return this.defaults;
  }

  public streamSaved(uid: string): Observable<SavedShader[]> {
    return this.savedShaders(uid).data$();
  }

  public async save(uid: string, shader: SavedShader): Promise<void> {
    await this.savedShaders(uid).setDoc(shader.id, shader);
  }

  /** Moves only which step of a saved shader is shown. */
  public async saveStep(uid: string, id: string, step: number): Promise<void> {
    await this.savedShaders(uid).updateDocById(id, {
      step,
      updatedAt: Date.now(),
    });
  }

  public async remove(uid: string, id: string): Promise<void> {
    await this.savedShaders(uid).deleteDoc(id);
  }

  private savedShaders(uid: string): Repo<SavedShader> {
    return this.db.createRepo<SavedShader>(savedShadersPath(uid));
  }
}
