import { inject, Injectable } from '@angular/core';
import { StageBusy } from '../busy/stage-busy';
import { FilmScreen } from '../films/film-screen';
import {
  bindingAt,
  type ControlInput,
  isNavigationButton,
  keyInput,
  mouseInput,
} from '../controls/control-bindings';
import { ControlBindings } from '../controls/control-bindings.service';
import { humanForInput } from '../controls/seat-input';
import { SteeringVector } from '@wolsok/feat-shared-bacteria-engine';
import { GameStateService } from '../state/game-state.service';
import { GameStateStore, isMatchUnderway } from '../state/game.states';
import { PlayerService } from '../state/player.service';
import { clientPoint, nearestFreeCrosshair, Pinch } from '../touch-controls';
import { ArenaStage } from './arena-stage';
import { StageFrame } from './stage-frame';
import { StageFullscreen } from './stage-fullscreen';

/** A key the stage answers itself, null for every other. */
export type StageKey = 'escape' | null;

/**
 * What the players do on the stage - fingers and the mouse on the arena,
 * the wheel, the keys and the touch pads - turned into the game's input.
 * Provided by the stage component, whose host listeners hand it the
 * document's keys.
 */
@Injectable()
export class StageInput {
  private readonly stage = inject(ArenaStage);
  private readonly frame = inject(StageFrame);
  private readonly fullscreen = inject(StageFullscreen);
  private readonly store = inject(GameStateStore);
  private readonly gameStateService = inject(GameStateService);
  private readonly playerService = inject(PlayerService);
  private readonly busy = inject(StageBusy);
  private readonly films = inject(FilmScreen);
  private readonly bindings = inject(ControlBindings);

  /** Which crosshair each active pointer is dragging: pointerId -> playerId. */
  private readonly draggedBy = new Map<number, number>();
  /** The fingers on the arena, two of which may pinch the camera. */
  private readonly pinch = new Pinch();

  /**
   * Takes a key pressed anywhere in the document. What Escape does - pause
   * a match, back out of a screen, and only from the main menu leave
   * fullscreen for the page - depends on the menu, so an Escape the game
   * takes comes back as `'escape'` for the stage to answer; every other key
   * is dealt with here, or left to the page. The browser takes its own
   * fullscreen off on Escape before this runs.
   *
   * While a film shows, and for a moment after, the keys are the film's
   * (`FilmScreen.keyDown`): Escape skips it, and nothing reaches the game.
   */
  public keyDown(event: KeyboardEvent): StageKey {
    if (this.films.keyDown(event)) {
      return null;
    }
    // Nor while a tap's work waits to run: Escape would back out of the
    // screen it belongs to, as the busy veil keeps a tap from doing.
    if (isTypingTarget(event.target) || this.busy.active()) {
      return null;
    }
    const input = keyInput(event.code);
    // A bound key wins over F and P, which a layout may print on it.
    const bound = bindingAt(this.bindings.table(), input) !== null;
    // F is handled here rather than in the store: the fullscreen request has
    // to happen inside the key event, browsers reject it otherwise.
    if (!bound && event.key.toLowerCase() === 'f' && !event.repeat) {
      this.fullscreen.set(!this.fullscreen.fullscreen());
      return null;
    }
    if (event.key === 'Escape') {
      return 'escape';
    }
    if (!bound && event.key.toLowerCase() === 'p') {
      if (!event.repeat) {
        this.gameStateService.togglePause();
      }
      return null;
    }
    // The boost and weapon inputs belong to the game only while a match is
    // on, and never while a button has the focus: a keyboard user pressing
    // Enter on "Reset" expects a reset, not a boost. Outside of a match
    // Space still scrolls. A weapon input counts only for a human who
    // carries a weapon; anyone else's does what it did before.
    // A countdown counts too: Space must not scroll then, and the boost and
    // the weapon wait for the match to run by themselves.
    if (
      this.matchUnderway() &&
      !isInteractiveTarget(event.target) &&
      this.fireBound(input, event.repeat)
    ) {
      // Space would scroll the page.
      event.preventDefault();
      return null;
    }
    // Keys steer by their place on the keyboard, whatever the layout or a
    // held Shift makes of them.
    this.gameStateService.addKeyPress(input);
    return null;
  }

  /**
   * Takes a key let go of anywhere in the document - but for the key that
   * skipped a film, whose release is the film's too: it must not press
   * what has the focus now.
   */
  public keyUp(event: KeyboardEvent): void {
    if (this.films.keyUp(event)) {
      return;
    }
    this.gameStateService.removeKeyPress(keyInput(event.code));
  }

  /**
   * The wheel zooms the camera over a big map, in or out - during a match
   * of one human; otherwise it shows the whole map and the wheel scrolls
   * the page.
   */
  public wheel(event: WheelEvent): void {
    if (!this.frame.zooms()) {
      return;
    }
    event.preventDefault();
    // In pixels: Firefox counts a mouse wheel's notches in lines.
    const perUnit =
      event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? 400
          : 1;
    this.frame.zoomBy(Math.exp((-event.deltaY * perUnit) / 500));
  }

  /**
   * Grabs the crosshair nearest to the touch and starts dragging it.
   *
   * Two pointers can be active at once, one per player, so both can play on the
   * same screen. A second finger with no crosshair left to grab pinches the
   * camera over a big map with the first, which lets go of its crosshair.
   */
  public pointerDown(event: PointerEvent): void {
    if (isOtherMouseButton(event)) {
      this.pressMouseButton(event);
      return;
    }
    const point = this.stage.arenaPoint(event);
    if (point == null) {
      return;
    }
    const playerId = nearestFreeCrosshair(
      this.stage.humans(),
      point,
      new Set(this.draggedBy.values())
    );
    if (playerId == null) {
      if (
        this.frame.zooms() &&
        this.pinch.start(event.pointerId, clientPoint(event))
      ) {
        this.draggedBy.clear();
        (event.target as Element).setPointerCapture?.(event.pointerId);
        event.preventDefault();
      }
      return;
    }
    this.draggedBy.set(event.pointerId, playerId);
    this.pinch.down(event.pointerId, clientPoint(event));
    // Keep receiving moves once the finger slides off the canvas.
    (event.target as Element).setPointerCapture?.(event.pointerId);
    this.playerService.setDragTarget(playerId, point.x, point.y);
    event.preventDefault();
  }

  public pointerMove(event: PointerEvent): void {
    // A second button pressed while one is held comes as a move.
    if (isOtherMouseButton(event) && isPressed(event)) {
      this.pressMouseButton(event);
    }
    const factor = this.pinch.move(event.pointerId, clientPoint(event));
    if (this.pinch.pinches(event.pointerId)) {
      this.frame.zoomBy(factor);
      event.preventDefault();
      return;
    }
    const playerId = this.draggedBy.get(event.pointerId);
    if (playerId == null) {
      return;
    }
    const point = this.stage.arenaPoint(event);
    if (point == null) {
      return;
    }
    this.playerService.setDragTarget(playerId, point.x, point.y);
    event.preventDefault();
  }

  /**
   * Releases the crosshair so another finger can grab it. The target itself
   * stays, so the crosshair finishes travelling to where the finger left it.
   */
  public pointerUp(event: PointerEvent): void {
    this.draggedBy.delete(event.pointerId);
    this.pinch.up(event.pointerId);
  }

  /**
   * Keeps the context menu off the arena while the right button is bound
   * and a match is on.
   */
  public contextMenu(event: MouseEvent): void {
    if (this.boundDuringMatch('Mouse2')) {
      event.preventDefault();
    }
  }

  /**
   * Keeps the back and forward buttons from leaving the page while they
   * are bound and a match is on - browsers go back on their release.
   */
  public mouseUp(event: MouseEvent): void {
    const input = mouseInput(event.button);
    if (input !== null && this.boundDuringMatch(input)) {
      event.preventDefault();
    }
  }

  /** Fires a player's boost - the button equivalent of Space / Enter. */
  public boost(playerId: number): void {
    this.gameStateService.boost(playerId);
  }

  /** Fires a player's weapon - the button next to the boost. */
  public fireWeapon(playerId: number): void {
    this.gameStateService.fireWeapon(playerId);
  }

  /** Pushes or releases a player's on-screen joystick. */
  public steer(playerId: number, vector: SteeringVector): void {
    this.playerService.setSteering(playerId, vector);
  }

  private matchUnderway(): boolean {
    return isMatchUnderway(this.store.snapshot().currentState);
  }

  private boundDuringMatch(input: ControlInput): boolean {
    return (
      this.matchUnderway() && bindingAt(this.bindings.table(), input) !== null
    );
  }

  /**
   * A mouse button other than the left one, which never drags a crosshair:
   * it fires the boost or weapon it is bound to during a match.
   */
  private pressMouseButton(event: PointerEvent): void {
    const input = mouseInput(event.button);
    if (input === null || !this.matchUnderway() || !this.fireBound(input)) {
      return;
    }
    // Cancelling the back and forward buttons' pointerdown would cancel
    // their mouseup too, the one event that keeps the page (`mouseUp`).
    if (!isNavigationButton(input)) {
      event.preventDefault();
    }
  }

  /**
   * Fires the boost or weapon an input is bound to - true when it is bound
   * to one for a human, even for a held key, which fires nothing again.
   */
  private fireBound(input: ControlInput, repeat = false): boolean {
    const humans = this.stage.humans();
    const table = this.bindings.table();
    const boosted = humanForInput(humans, table, input, 'boost');
    if (boosted !== null) {
      if (!repeat) {
        this.boost(boosted.id);
      }
      return true;
    }
    const armed = humanForInput(humans, table, input, 'weapon');
    if (armed !== null) {
      if (!repeat) {
        this.fireWeapon(armed.id);
      }
      return true;
    }
    return false;
  }
}

/** The `buttons` bit of each `PointerEvent.button` other than the left one. */
const BUTTON_BITS: Readonly<Record<number, number>> = {
  1: 4,
  2: 2,
  3: 8,
  4: 16,
};

/** True for a mouse's button other than the left one. */
function isOtherMouseButton(event: PointerEvent): boolean {
  return event.pointerType === 'mouse' && event.button > 0;
}

/** True when the button the event is about is held down. */
function isPressed(event: PointerEvent): boolean {
  return ((event.buttons ?? 0) & (BUTTON_BITS[event.button] ?? 0)) !== 0;
}

/**
 * True while the key went to a control rather than to the game.
 *
 * Anything inside an overlay counts too: the level picker is a combobox whose
 * panel lives in the CDK overlay container, and typing a level name there must
 * not throw the page into fullscreen.
 */
function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (element == null || typeof element.closest !== 'function') {
    return false;
  }
  return (
    element.isContentEditable ||
    element.closest(
      'input, textarea, select, [contenteditable="true"], [role="combobox"], [role="listbox"], [role="option"], .cdk-overlay-container'
    ) != null
  );
}

/**
 * True while the key went to a focused control that Space or Enter activates,
 * such as a button or a toggle. A disabled control cannot be activated, so a
 * key pressed on it still belongs to the game - the Start button keeps the
 * focus after it kicked off the match and gets disabled.
 */
function isInteractiveTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (element == null || typeof element.closest !== 'function') {
    return false;
  }
  const control = element.closest<HTMLElement>(
    'button, a[href], [role="button"], [role="radio"], [role="checkbox"], [role="switch"], [role="tab"], [role="menuitem"]'
  );
  if (control == null) {
    return false;
  }
  return !(
    (control as HTMLButtonElement).disabled ||
    control.getAttribute('aria-disabled') === 'true'
  );
}
