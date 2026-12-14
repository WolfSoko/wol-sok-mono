/**
 * The type guards the engine reads stored and parsed values with
 * (`lib/state/is-object.ts`), imported as
 * `@wolsok/feat-shared-bacteria-engine/guards` by the game's code that loads
 * at start: the main entry would put the whole engine into the start's
 * chunks, so an engine change renamed them all (#3427).
 */
export { isInteger, isObject } from './lib/state/is-object';
