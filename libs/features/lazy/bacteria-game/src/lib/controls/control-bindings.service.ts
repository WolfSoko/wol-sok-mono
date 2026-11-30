import { Injectable, signal, type Signal } from '@angular/core';
import {
  type ControlBindingsTable,
  DEFAULT_CONTROL_BINDINGS,
  sameBindings,
} from './control-bindings';
import type { KeyboardLayout } from './input-label';

/** The part of `navigator.keyboard` the labels read, where a browser has it. */
interface LayoutSource {
  getLayoutMap?(): Promise<KeyboardLayout>;
}

/**
 * The bindings in force on this device, for whatever reads input: the
 * stage, the steering and the screens that show the keys. The settings
 * (`GameSettingsService`) keep and store them and hand each change on
 * here, so the players' input never waits on storage.
 */
@Injectable({ providedIn: 'root' })
export class ControlBindings {
  private readonly current = signal<ControlBindingsTable>(
    DEFAULT_CONTROL_BINDINGS
  );
  private readonly layoutMap = signal<KeyboardLayout | undefined>(undefined);
  private layoutAsked = false;

  /** The bindings of both seats. */
  public readonly table: Signal<ControlBindingsTable> =
    this.current.asReadonly();
  /** What the keyboard's layout prints on each key, once the browser said. */
  public readonly layout: Signal<KeyboardLayout | undefined> =
    this.layoutMap.asReadonly();

  public set(table: ControlBindingsTable): void {
    if (!sameBindings(table, this.current())) {
      this.current.set(table);
    }
  }

  /**
   * Asks the browser once what its keyboard layout prints on each key, so
   * a label shows Z where an AZERTY keyboard has it. A browser without the
   * Keyboard API, or one that refuses, leaves the US layout's labels.
   */
  public loadLayout(): void {
    if (this.layoutAsked) {
      return;
    }
    this.layoutAsked = true;
    const keyboard = (
      globalThis.navigator as { keyboard?: LayoutSource } | undefined
    )?.keyboard;
    keyboard
      ?.getLayoutMap?.()
      .then((layout) => this.layoutMap.set(layout))
      .catch(() => undefined);
  }
}
