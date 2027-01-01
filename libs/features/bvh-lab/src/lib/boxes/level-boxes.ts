import { Box } from '../ray/ray-walk';

/** The boxes of one level of a tree, as the worker hands them over. */
export interface LevelBoxes {
  readonly count: number;
  /** `BOX_WORDS` each; empty when there are too many to draw */
  readonly words: Uint32Array<ArrayBuffer>;
}

/** With more boxes than that there is nothing left to see. */
export const MOST_BOXES = 4096;

/** Words per box: `LevelBox` in native/tinybvh.cpp. */
export const BOX_WORDS = 7;

export interface LabelledBox extends Box {
  /** the number the layer "BVH level" takes its colour from */
  readonly label: number;
}

export function readBoxes(words: Uint32Array): readonly LabelledBox[] {
  const floats = new Float32Array(words.buffer, words.byteOffset, words.length);
  return Array.from({ length: words.length / BOX_WORDS }, (_, index) => {
    const at = index * BOX_WORDS;
    return {
      label: words[at],
      low: [floats[at + 1], floats[at + 2], floats[at + 3]],
      high: [floats[at + 4], floats[at + 5], floats[at + 6]],
    };
  });
}
