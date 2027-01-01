import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';

const KEY_STEP = 0.02;
const KEYS: Readonly<Record<string, (at: number) => number>> = {
  ArrowLeft: (at) => at - KEY_STEP,
  ArrowRight: (at) => at + KEY_STEP,
  ArrowDown: (at) => at - KEY_STEP,
  ArrowUp: (at) => at + KEY_STEP,
  Home: () => 0,
  End: () => 1,
};
const clamp = (at: number): number => Math.min(1, Math.max(0, at));

/** The line between the two variants, dragged or moved with the arrow keys. */
@Component({
  selector: 'feat-lazy-bvh-lab-divider',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<span class="grip" aria-hidden="true">‹ ›</span>',
  styleUrl: './bvh-divider.component.scss',
  host: {
    role: 'slider',
    tabindex: '0',
    'aria-label': 'Divider between variant A and B',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    '[attr.aria-valuenow]': 'percent()',
    '[style.inset-inline-start.%]': 'position() * 100',
    '(pointerdown)': 'grab($event)',
    '(pointermove)': 'drag($event)',
    '(pointerup)': 'release()',
    '(pointercancel)': 'release()',
    '(keydown)': 'press($event)',
  },
})
export class BvhDividerComponent {
  /** 0–1 across the stage */
  public readonly position = input.required<number>();
  public readonly moved = output<number>();

  protected readonly percent = computed(() =>
    Math.round(this.position() * 100)
  );
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private dragging = false;

  protected grab(event: PointerEvent): void {
    this.dragging = true;
    this.host.nativeElement.setPointerCapture?.(event.pointerId);
  }

  protected drag(event: PointerEvent): void {
    const stage = this.host.nativeElement.parentElement;
    if (!this.dragging || !stage) {
      return;
    }
    const { left, width } = stage.getBoundingClientRect();
    this.moved.emit(clamp((event.clientX - left) / width));
  }

  protected release(): void {
    this.dragging = false;
  }

  protected press(event: KeyboardEvent): void {
    const move = KEYS[event.key];
    if (move) {
      event.preventDefault();
      // the stage would turn the camera
      event.stopPropagation();
      this.moved.emit(clamp(move(this.position())));
    }
  }
}
