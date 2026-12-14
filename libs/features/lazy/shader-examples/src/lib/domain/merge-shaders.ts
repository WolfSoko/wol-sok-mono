import {
  DefaultShader,
  SavedShader,
  ShaderCode,
} from '../model/shader-code.model';

/**
 * The shaders the page shows: the defaults in their numeric order, each
 * replaced by the user's saved change if there is one, then the user's
 * own shaders in the order they were created.
 */
export function mergeShaders(
  defaults: readonly DefaultShader[],
  saved: readonly SavedShader[]
): ShaderCode[] {
  const changes = new Map(
    saved
      .filter((shader) => shader.defaultId !== null)
      .map((shader) => [shader.defaultId, shader])
  );
  const own = saved
    .filter((shader) => shader.defaultId === null)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(fromSaved);
  const shownDefaults = [...defaults]
    .sort(byNumericId)
    .map((shader) => fromDefault(shader, changes.get(shader.id)));
  return [...shownDefaults, ...own];
}

/** A default as first loaded: one step, its bundled code. */
export function fromDefault(
  shader: DefaultShader,
  change?: SavedShader
): ShaderCode {
  if (change) {
    return { ...fromSaved(change), id: shader.id, defaultId: shader.id };
  }
  return {
    id: shader.id,
    description: shader.description,
    code: shader.code,
    steps: [shader.code],
    step: 0,
    defaultId: shader.id,
    changed: false,
    createdAt: 0,
  };
}

function fromSaved(shader: SavedShader): ShaderCode {
  return {
    id: shader.id,
    description: shader.description,
    code: shader.steps[shader.step] ?? '',
    steps: shader.steps,
    step: shader.step,
    defaultId: shader.defaultId,
    changed: true,
    createdAt: shader.createdAt,
  };
}

function byNumericId(a: DefaultShader, b: DefaultShader): number {
  const byNumber = Number(a.id) - Number(b.id);
  return Number.isNaN(byNumber) ? a.id.localeCompare(b.id) : byNumber;
}
