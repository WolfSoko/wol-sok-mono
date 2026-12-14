import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';
import { canStepBack, canStepForward } from '../domain/shader-steps';
import { isOwnShader, ShaderCode } from '../model/shader-code.model';
import { ShaderCodeService } from '../state/shader-code.service';
import { ConfirmDeleteDialogComponent } from './confirm-delete-dialog.component';

/** Steps, reset, copy and delete of one shader. */
@Component({
  selector: 'lzy-ft-shad-ex-shader-toolbar',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './shader-toolbar.component.html',
  styleUrl: './shader-toolbar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShaderToolbarComponent {
  private readonly shaders = inject(ShaderCodeService);
  private readonly dialog = inject(MatDialog);

  public readonly shader = input.required<ShaderCode>();

  protected readonly canSave = this.shaders.canSave;
  protected readonly canStepBack = computed(() => canStepBack(this.shader()));
  protected readonly canStepForward = computed(() =>
    canStepForward(this.shader())
  );
  protected readonly canReset = computed(
    () => !isOwnShader(this.shader()) && this.shader().changed
  );
  protected readonly canDelete = computed(
    () => this.canSave && isOwnShader(this.shader())
  );
  protected readonly stepLabel = computed(
    () => `Step ${this.shader().step + 1} of ${this.shader().steps.length}`
  );

  protected stepBack(): Promise<void> {
    return this.shaders.stepBack(this.shader());
  }

  protected stepForward(): Promise<void> {
    return this.shaders.stepForward(this.shader());
  }

  protected reset(): Promise<void> {
    return this.shaders.reset(this.shader());
  }

  protected async copy(): Promise<void> {
    await this.shaders.copy(this.shader());
  }

  protected async remove(): Promise<void> {
    const shader = this.shader();
    const confirmed = await firstValueFrom(
      this.dialog
        .open(ConfirmDeleteDialogComponent, { data: shader.description })
        .afterClosed()
    );
    if (confirmed === true) {
      await this.shaders.remove(shader);
    }
  }
}
