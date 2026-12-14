/** A shader's saved versions and the one shown. */
export interface ShaderSteps {
  readonly steps: readonly string[];
  readonly step: number;
}

/** How many saved versions a shader keeps; the oldest goes first. */
export const MAX_STEPS = 50;

/**
 * How much code all steps of a shader hold together, so a saved shader
 * stays well below Firestore's 1 MiB per document; the oldest goes first.
 */
export const MAX_STEPS_LENGTH = 500_000;

/**
 * Appends `code` after the shown step. Later steps go, as with undo/redo,
 * and beyond `MAX_STEPS` the oldest. The same code as shown adds nothing.
 */
export function recordStep(current: ShaderSteps, code: string): ShaderSteps {
  if (current.steps[current.step] === code) {
    return current;
  }
  const steps = withinLimits([
    ...current.steps.slice(0, current.step + 1),
    code,
  ]);
  return { steps, step: steps.length - 1 };
}

/** Drops the oldest steps beyond `MAX_STEPS` and `MAX_STEPS_LENGTH`. */
function withinLimits(steps: string[]): string[] {
  const kept = steps.slice(-MAX_STEPS);
  let length = kept.reduce((sum, step) => sum + step.length, 0);
  while (kept.length > 1 && length > MAX_STEPS_LENGTH) {
    length -= kept.shift()?.length ?? 0;
  }
  return kept;
}

export function canStepBack(current: ShaderSteps): boolean {
  return current.step > 0;
}

export function canStepForward(current: ShaderSteps): boolean {
  return current.step < current.steps.length - 1;
}

export function stepBack(current: ShaderSteps): ShaderSteps {
  return canStepBack(current)
    ? { steps: current.steps, step: current.step - 1 }
    : current;
}

export function stepForward(current: ShaderSteps): ShaderSteps {
  return canStepForward(current)
    ? { steps: current.steps, step: current.step + 1 }
    : current;
}
