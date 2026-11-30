import { MAX_VOLUME } from '../settings/setting-table';

/** The device's sound settings, as a film reads them. */
export interface FilmSoundSettings {
  /** The sound switch over everything. */
  readonly sound: boolean;
  readonly music: boolean;
  /** From 0 to `MAX_VOLUME`. */
  readonly musicVolume: number;
  readonly effects: boolean;
  /** From 0 to `MAX_VOLUME`. */
  readonly effectsVolume: number;
}

/**
 * How loud a film plays, from 0 (muted) to 1. A film's one track mixes
 * music and effects, so it plays as loud as the louder of the two the
 * player left on, and is muted with the sound switch off or both of them
 * off. Squared like the game's own volumes (the sound lib's `perceived`),
 * so a slider half way sounds about half as loud in a film too.
 */
export function filmVolume(settings: FilmSoundSettings): number {
  if (!settings.sound) {
    return 0;
  }
  const music = settings.music ? settings.musicVolume : 0;
  const effects = settings.effects ? settings.effectsVolume : 0;
  const level = Math.max(music, effects) / MAX_VOLUME;
  return level * level;
}
