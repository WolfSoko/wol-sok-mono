import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import type { TranslationKey } from '../i18n/game-texts';
import { I18nService } from '../i18n/i18n.service';
import { TranslatePipe } from '../i18n/translate.pipe';
import { GameSettingsService } from '../settings.service';
import {
  type BindingSlot,
  CONTROL_ACTIONS,
  type ControlAction,
  type ControlInput,
  DEFAULT_CONTROL_BINDINGS,
  isNavigationButton,
  isReservedKey,
  keyInput,
  mouseInput,
  rebind,
  type RebindRefusal,
  sameBindings,
  type Seat,
  SEATS,
} from './control-bindings';
import { ControlBindings } from './control-bindings.service';
import { inputText } from './input-label';

/** The seats' names, as the colour picker calls them. */
const SEAT_NAMES: Readonly<Record<Seat, TranslationKey>> = {
  left: 'controls.colors.left',
  right: 'controls.colors.right',
};

const REFUSALS: Readonly<Record<RebindRefusal, TranslationKey>> = {
  reserved: 'settings.controls.reserved',
  'mouse-steering': 'settings.controls.mouseSteering',
  'mouse-swap': 'settings.controls.mouseSwap',
  invalid: 'settings.controls.invalid',
};

/**
 * The Settings section that rebinds the controls: per seat a button for
 * each action, showing its key or mouse button. Activating one listens
 * for the next key, or a mouse button other than the left one pressed on
 * it; Escape, the left button or leaving the button cancels. An input
 * another action holds swaps the two, and a line says what changed.
 *
 * A key it takes never reaches the stage, whose document listener would
 * answer F with fullscreen or P with a pause.
 */
@Component({
  selector: 'feat-lazy-bac-game-controls-settings',
  imports: [MatButtonModule, TranslatePipe],
  templateUrl: './controls-settings.component.html',
  styleUrl: './controls-settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ControlsSettingsComponent {
  private readonly settings = inject(GameSettingsService);
  private readonly bindings = inject(ControlBindings);
  private readonly i18n = inject(I18nService);

  /** The action waiting for its new input, null while none listens. */
  protected readonly listening = signal<BindingSlot | null>(null);
  /** What the last change did, or why it did not happen. */
  protected readonly note = signal('');
  /** The code of the key just taken, whose release must not click again. */
  private takenKey: string | null = null;

  /** Each seat with its actions and the inputs they are bound to. */
  protected readonly seats = computed(() => {
    const table = this.settings.value('controls');
    return SEATS.map((seat) => ({
      seat,
      name: SEAT_NAMES[seat],
      actions: CONTROL_ACTIONS.map((action) => ({
        action,
        name: actionKey(action),
        input: this.text(table[seat][action]),
      })),
    }));
  });

  protected readonly isDefault = computed(() =>
    sameBindings(this.settings.value('controls'), DEFAULT_CONTROL_BINDINGS)
  );

  public constructor() {
    this.bindings.loadLayout();
  }

  protected isListening(seat: Seat, action: ControlAction): boolean {
    const slot = this.listening();
    return slot?.seat === seat && slot.action === action;
  }

  /** The binding button's name for screen readers. */
  protected changeLabel(seat: Seat, action: ControlAction): string {
    return this.i18n.t('settings.controls.change', {
      action: this.i18n.t(actionKey(action)),
      seat: this.i18n.t(SEAT_NAMES[seat]),
      input: this.text(this.settings.value('controls')[seat][action]),
    });
  }

  /**
   * A click on a binding starts listening for it, or stops again. It takes
   * the focus, which WebKit gives no button on a click, for the keys.
   */
  protected toggle(seat: Seat, action: ControlAction, event: Event): void {
    (event.currentTarget as HTMLElement | null)?.focus();
    this.listening.set(
      this.isListening(seat, action) ? null : { seat, action }
    );
  }

  protected cancel(): void {
    this.listening.set(null);
  }

  /** A key pressed on a listening binding becomes its input. */
  protected keyDown(event: KeyboardEvent): void {
    const slot = this.listening();
    if (slot === null) {
      return;
    }
    // Keep the key from the stage - and Tab, refused below, moves on.
    event.stopPropagation();
    this.takenKey = event.code;
    if (event.key === 'Tab') {
      this.refuse('reserved', event.code);
      return;
    }
    event.preventDefault();
    if (event.key === 'Escape') {
      this.cancel();
    } else if (isReservedKey(event.key, event.code)) {
      this.refuse('reserved', event.code);
    } else {
      this.bind(slot, keyInput(event.code));
    }
  }

  /**
   * The release of the key just taken: Firefox clicks a button on the
   * release of Space, which would listen again.
   */
  protected keyUp(event: KeyboardEvent): void {
    if (event.code === this.takenKey) {
      this.takenKey = null;
      event.preventDefault();
      event.stopPropagation();
    }
  }

  /** A mouse button other than the left one, pressed on a listening binding. */
  protected pointerDown(event: PointerEvent): void {
    const slot = this.listening();
    const input = mouseInput(event.button);
    if (slot === null || input === null) {
      return;
    }
    // The back and forward buttons are kept from the page on their mouseup,
    // which a cancelled pointerdown would never send.
    if (!isNavigationButton(input)) {
      event.preventDefault();
    }
    this.bind(slot, input);
  }

  /** Keeps the binding buttons' own menu and the back and forward buttons. */
  protected keepMouse(event: MouseEvent): void {
    if (event.button !== 0) {
      event.preventDefault();
    }
  }

  protected reset(): void {
    this.settings.set('controls', DEFAULT_CONTROL_BINDINGS);
    this.listening.set(null);
    this.note.set(this.i18n.t('settings.controls.resetDone'));
  }

  private bind(slot: BindingSlot, input: ControlInput): void {
    const result = rebind(this.settings.value('controls'), slot, input);
    if (!result.ok) {
      this.refuse(result.reason, input);
      return;
    }
    this.settings.set('controls', result.table);
    this.listening.set(null);
    const bound = {
      input: this.text(input),
      action: this.i18n.t(actionKey(slot.action)),
      seat: this.i18n.t(SEAT_NAMES[slot.seat]),
    };
    const { swapped } = result;
    this.note.set(
      swapped === null
        ? this.i18n.t('settings.controls.bound', bound)
        : this.i18n.t('settings.controls.swapped', {
            ...bound,
            otherAction: this.i18n.t(actionKey(swapped.action)),
            otherSeat: this.i18n.t(SEAT_NAMES[swapped.seat]),
            oldInput: this.text(swapped.input),
          })
    );
  }

  private refuse(reason: RebindRefusal, input: ControlInput): void {
    this.listening.set(null);
    this.note.set(this.i18n.t(REFUSALS[reason], { input: this.text(input) }));
  }

  private text(input: ControlInput): string {
    return inputText(input, this.bindings.layout(), (key) => this.i18n.t(key));
  }
}

function actionKey(action: ControlAction): TranslationKey {
  return `settings.controls.actions.${action}`;
}
