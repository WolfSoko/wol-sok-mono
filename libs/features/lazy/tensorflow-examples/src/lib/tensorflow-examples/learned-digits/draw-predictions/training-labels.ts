export interface LossValue {
  batch: number;
  loss: number;
  set: string;
}

export interface AccuracyValue {
  batch: number;
  accuracy: number;
  set: string;
}

const DECIMALS = 2;
const PERCENT = 100;

/** "Last accuracy: 91.00%" for the newest value, or null without values. */
export function lastAccuracyLabel(values: AccuracyValue[]): string | null {
  const last = values.at(-1);
  return last
    ? `Last accuracy: ${(last.accuracy * PERCENT).toFixed(DECIMALS)}%`
    : null;
}

/** "Last loss: 0.31" for the newest value, or null without values. */
export function lastLossLabel(values: LossValue[]): string | null {
  const last = values.at(-1);
  return last ? `Last loss: ${last.loss.toFixed(DECIMALS)}` : null;
}
