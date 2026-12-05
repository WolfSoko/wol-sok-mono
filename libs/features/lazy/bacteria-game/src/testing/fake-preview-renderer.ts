import { Provider } from '@angular/core';
import {
  LEVEL_PREVIEW_RENDERER,
  LevelPreviewRenderer,
} from '../lib/menu/new-game/level-preview.service';

/**
 * Draws a fake preview URL per level and notes each drawing - the test DOM
 * has no canvas to draw the real ones on.
 */
export class FakePreviewRenderer implements LevelPreviewRenderer {
  public readonly drawn: string[] = [];
  /** The URLs let go of, in order. */
  public readonly released: string[] = [];

  public constructor(
    public readonly supported = true,
    private readonly fails: readonly string[] = []
  ) {}

  /** Notes the level - `level@arena` in another level's arena. */
  public async render(
    levelId: string,
    arena: string | null = null
  ): Promise<string | null> {
    const drawn = arena === null ? levelId : `${levelId}@${arena}`;
    this.drawn.push(drawn);
    return this.fails.includes(levelId) ? null : fakePreviewUrl(drawn);
  }

  public release(url: string): void {
    this.released.push(url);
  }
}

/** The URL the fake draws for a level - `level@arena` in another's arena. */
export function fakePreviewUrl(levelId: string): string {
  return `data:image/webp;base64,${levelId}`;
}

/** Previews drawn by a fake, as if the browser had a canvas. */
export function provideFakePreviews(
  renderer: LevelPreviewRenderer = new FakePreviewRenderer()
): Provider {
  return { provide: LEVEL_PREVIEW_RENDERER, useValue: renderer };
}

/** Waits until the previews asked for are drawn, one idle slot each. */
export async function drawPreviews(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
