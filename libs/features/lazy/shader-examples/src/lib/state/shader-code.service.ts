import { Injectable, inject } from '@angular/core';
import { ShaderCodeDataService } from '../data-access/shader-code-data.service';
import { ShaderCode } from '../model/shader-code.model';

import { ShaderCodeStore } from './shader-code.store';

@Injectable({
  providedIn: 'root',
})
export class ShaderCodeService {
  private readonly shaderCodeStore = inject(ShaderCodeStore);
  private readonly shaderCodeDataService = inject(ShaderCodeDataService);

  public get(): void {
    this.shaderCodeDataService
      .streamShaders()
      .subscribe((entities: ShaderCode[]) => {
        this.shaderCodeStore.set(entities);
      });
  }

  /** Applies an edit in this tab; edits are never saved (#3354). */
  public update(shader: ShaderCode, code: string): void {
    this.shaderCodeStore.update(shader.id, { code });
  }
}
