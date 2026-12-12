import type { TranslationParams } from '@wolsok/feat-shared-bacteria-engine';
import type { TranslationKey } from '../i18n/game-texts';
import type { ControlBindingsTable } from './control-bindings';
import { inputText, type KeyboardLayout, steeringText } from './input-label';

/** What the training tips name of the bindings in force (#3327). */
export interface TrainingTipParams extends TranslationParams {
  /** The left seat's steering: "W A S D" by default. */
  readonly steerLeft: string;
  /** The right seat's steering: "the arrow keys" by default. */
  readonly steerRight: string;
  /** The left seat's boost: "Space" by default. */
  readonly boost: string;
}

/**
 * The keys a training tip names, from the bindings in force. Against the
 * dummy and the computer the one human steers with both seats' keys, so
 * the steering tip names both; the boost tip names the left seat's boost,
 * as it did before the keys could be rebound.
 */
export function trainingTipParams(
  table: ControlBindingsTable,
  layout: KeyboardLayout | undefined,
  t: (key: TranslationKey) => string
): TrainingTipParams {
  return {
    steerLeft: steeringText(table.left, layout, t, 'trainingTips.arrows'),
    steerRight: steeringText(table.right, layout, t, 'trainingTips.arrows'),
    boost: inputText(table.left.boost, layout, t),
  };
}
