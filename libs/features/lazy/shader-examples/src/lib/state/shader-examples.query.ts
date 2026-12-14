import { Injectable, inject } from '@angular/core';
import { Query } from '@datorama/akita';
import {
  ShaderExampleState,
  ShaderExamplesUIStore,
} from './shader-examples.store';

@Injectable({
  providedIn: 'root',
})
export class ShaderExamplesUIQuery extends Query<ShaderExampleState> {
  public readonly showFps = this.select((session) => session.showFps);
  public readonly showCodeEditor = this.select(
    (session) => session.showCodeEditor
  );
  public readonly currentPage = this.select((session) => session.currentPage);
  public readonly isSmallScreen = this.select(
    (session) => session.isSmallScreen
  );
  public readonly pagedShaders = this.select((session) => session.pagedShaders);
  public readonly animationState = this.select(
    (session) => session.animationState
  );

  constructor() {
    const store = inject(ShaderExamplesUIStore);

    super(store);
  }
}
