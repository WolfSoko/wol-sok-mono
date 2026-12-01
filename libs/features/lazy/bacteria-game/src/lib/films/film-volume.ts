import type { SoundSettings } from '@wolsok/feat-bacteria-sound';

/**
 * How loud a film plays, from 0 (muted) to 1, read from the sound settings
 * as the game's own sound reads them. A film's one track mixes music and
 * effects, so it plays as loud as the louder of the two the player left
 * on, and is muted with the sound switch off or both of them off. Squared
 * like the game's own volumes (the sound lib's `perceived`), so a slider
 * half way sounds about half as loud in a film too.
 */
export function filmVolume(sound: SoundSettings): number {
  if (!sound.sound()) {
    return 0;
  }
  const music = sound.music() ? sound.musicVolume() : 0;
  const effects = sound.effects() ? sound.effectsVolume() : 0;
  const level = Math.max(music, effects);
  return level * level;
}
