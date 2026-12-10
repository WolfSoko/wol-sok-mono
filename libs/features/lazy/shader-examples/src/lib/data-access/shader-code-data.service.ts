import { inject, Injectable } from '@angular/core';
import { DatabaseService } from '@wolsok/shared-data-access';
import { Observable } from 'rxjs';
import { shareReplay } from 'rxjs/operators';
import { ShaderCode } from '../model/shader-code.model';

const DEFAULT_SHADERS_PATH = '/angularExamples/shaderExamples/defaultShaders';

/**
 * Reads the bundled example shaders. Edits stay in the tab: nothing is
 * written back (#3354).
 */
@Injectable({ providedIn: 'root' })
export class ShaderCodeDataService {
  private readonly db = inject(DatabaseService);

  private shaders?: Observable<ShaderCode[]>;

  public streamShaders(): Observable<ShaderCode[]> {
    this.shaders ??= this.db
      .createRepo<ShaderCode>(DEFAULT_SHADERS_PATH)
      .data$()
      .pipe(shareReplay(1));
    return this.shaders;
  }
}
