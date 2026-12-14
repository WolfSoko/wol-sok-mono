import { ShaderSteps } from '../domain/shader-steps';

/** The longest description `firestore.rules` of the shell accepts. */
export const MAX_DESCRIPTION_LENGTH = 100;

/** A bundled example shader, as the `defaultShaders` collection holds it. */
export interface DefaultShader {
  id: string;
  code: string;
  description: string;
}

/**
 * A signed-in user's shader document: a changed default (`defaultId` set,
 * stored as `default-<defaultId>`) or a shader of their own.
 */
export interface SavedShader extends ShaderSteps {
  id: string;
  description: string;
  defaultId: string | null;
  createdAt: number;
  updatedAt: number;
}

/** A shader as the page shows it: the code is its shown step. */
export interface ShaderCode extends ShaderSteps {
  id: string;
  description: string;
  code: string;
  /** The default it is or changes; `null` for a user's own shader. */
  defaultId: string | null;
  /** A default that differs from the bundled one (offers a reset). */
  changed: boolean;
  /** When the user first saved it; `0` while not saved. */
  createdAt: number;
}

/** The id of the user document that saves `shader`. */
export function savedShaderId(shader: Pick<ShaderCode, 'id' | 'defaultId'>) {
  return shader.defaultId === null ? shader.id : `default-${shader.defaultId}`;
}

export function isOwnShader(shader: Pick<ShaderCode, 'defaultId'>): boolean {
  return shader.defaultId === null;
}
