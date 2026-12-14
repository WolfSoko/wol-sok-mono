import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { Observable } from 'rxjs';
import {
  ShaderCodeService,
  ShaderExamplesService,
  ShaderExamplesUIQuery,
} from '../state';

@Component({
  imports: [
    CommonModule,
    MatCheckboxModule,
    MatButtonModule,
    MatIconModule,
    FormsModule,
  ],
  selector: 'lzy-ft-shad-ex-options',
  templateUrl: './shader-examples-options.component.html',
  styleUrls: ['./shader-examples-options.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShaderExamplesOptionsComponent {
  private shaderExamplesQuery = inject(ShaderExamplesUIQuery);
  private shaderExamplesService = inject(ShaderExamplesService);

  /** New shaders need a sign-in, which only the shell has. */
  readonly canSave = inject(ShaderCodeService).canSave;

  readonly isLoading: Observable<boolean>;
  readonly showFps: Observable<boolean>;
  readonly showCodeEditor: Observable<boolean>;

  constructor() {
    this.isLoading = this.shaderExamplesQuery.selectLoading();
    this.showFps = this.shaderExamplesQuery.showFps;
    this.showCodeEditor = this.shaderExamplesQuery.showCodeEditor;
  }

  toggleShowFPS() {
    this.shaderExamplesService.toggleShowFps();
  }

  toggleShowCodeEditor() {
    this.shaderExamplesService.toggleShowEditor();
  }

  createShader(): Promise<void> {
    return this.shaderExamplesService.createShader();
  }
}
