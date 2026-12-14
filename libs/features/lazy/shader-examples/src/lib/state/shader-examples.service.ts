import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Injectable, inject } from '@angular/core';
import { transaction as Transaction } from '@datorama/akita';
import { EMPTY, Subject, throwError, TimeoutError } from 'rxjs';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  filter,
  take,
  timeout,
} from 'rxjs/operators';
import { ShaderCode } from '../model/shader-code.model';
import { ShaderCodeQuery } from './shader-code.query';
import { ShaderCodeService } from './shader-code.service';
import { ShaderExamplesUIQuery } from './shader-examples.query';
import {
  PageState,
  ShaderExampleState,
  ShaderExamplesUIStore,
} from './shader-examples.store';

/** How long the typing pauses before an edit recompiles the shader. */
export const EDIT_DEBOUNCE_MS = 2500;

@Injectable({
  providedIn: 'root',
})
export class ShaderExamplesService {
  private readonly shaderExamplesUIStore = inject(ShaderExamplesUIStore);
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly shaderCodeQuery = inject(ShaderCodeQuery);
  private readonly shaderExamplesQuery = inject(ShaderExamplesUIQuery);
  private readonly shaderCodeService = inject(ShaderCodeService);

  private readonly updateShaderSubject = new Subject<{
    shader: ShaderCode;
    code: string;
  }>();

  constructor() {
    this.shaderCodeService.get();
    // Recompile once the typing pauses, not on every key.
    this.updateShaderSubject
      .pipe(
        debounceTime(EDIT_DEBOUNCE_MS),
        distinctUntilChanged(
          (x1, x2) => x1.shader.id === x2.shader.id && x1.code === x2.code
        )
      )
      .subscribe(({ shader, code }) =>
        this.shaderCodeService.edit(shader, code)
      );

    this.breakpointObserver
      .observe([Breakpoints.HandsetLandscape, Breakpoints.HandsetPortrait])
      .subscribe((result) => {
        this.updateScreenSize(result.matches);
      });

    this.shaderCodeQuery.selectAll().subscribe((shaderCodes) => {
      this.updateCurrentPage({ length: shaderCodes.length || 0 });
    });
  }

  public toggleShowFps() {
    this.shaderExamplesUIStore.update((state) => ({
      showFps: !state.showFps,
    }));
  }

  @Transaction()
  public toggleShowEditor() {
    const snapshot = this.shaderExamplesQuery.getValue();
    if (!snapshot.showCodeEditor) {
      this.updateShadersPerPage(1);
    }
    this.shaderExamplesUIStore.update((state) => {
      return { showCodeEditor: !state.showCodeEditor };
    });
  }

  private updateShadersPerPage(pageSize: number) {
    this.updateCurrentPage({ pageSize });
  }

  @Transaction()
  public updateScreenSize(isSmall: boolean) {
    if (isSmall) {
      this.updateShadersPerPage(1);
    }
    this.shaderExamplesUIStore.update({
      isSmallScreen: isSmall,
    });
  }

  @Transaction()
  public updateCurrentPage(currentPage: Partial<PageState>) {
    this.shaderExamplesUIStore.update(this.updatePageEventFn(currentPage));
    this.updatePagedShaders();
  }

  public updateAnimationState(
    animationState: '' | 'fadeOutRight' | 'fadeOutLeft'
  ) {
    this.shaderExamplesUIStore.update({ animationState });
  }

  /** Creates a shader of the user's own and pages to it. */
  public async createShader(): Promise<void> {
    await this.shaderCodeService.create();
    this.showLastPage();
  }

  private showLastPage(): void {
    const { length, pageSize } =
      this.shaderExamplesQuery.getValue().currentPage;
    const lastPageIndex = Math.max(0, Math.ceil(length / pageSize) - 1);
    this.updateCurrentPage({ pageIndex: lastPageIndex });
  }

  public updateShaderCode(shader: ShaderCode, code: string) {
    this.updateShaderSubject.next({ shader, code });
  }

  private updatePagedShaders(
    shaderCodes: ShaderCode[] = this.shaderCodeQuery.getAll()
  ) {
    this.shaderExamplesQuery.animationState
      .pipe(
        filter((animationState) => animationState === ''),
        take(1),
        timeout(500),
        catchError((error) =>
          error instanceof TimeoutError ? EMPTY : throwError(error)
        )
      )
      .subscribe({
        complete: () => {
          this.shaderExamplesUIStore.update((state) => {
            const event = state.currentPage;
            const startIndex = event.pageSize * event.pageIndex;
            return {
              pagedShaders: shaderCodes.slice(
                startIndex,
                startIndex + event.pageSize
              ),
            };
          });
        },
      });
  }

  private updatePageEventFn(newPageEvent: Partial<PageState>) {
    return (state: ShaderExampleState) => ({
      currentPage: { ...state.currentPage, ...newPageEvent },
    });
  }
}
