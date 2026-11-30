import { MAX_VOLUME } from '../settings/setting-table';
import { type FilmSoundSettings, filmVolume } from './film-volume';

const ALL_ON: FilmSoundSettings = {
  sound: true,
  music: true,
  musicVolume: MAX_VOLUME,
  effects: true,
  effectsVolume: MAX_VOLUME,
};

describe('filmVolume', () => {
  it('plays at full volume with everything turned up', () => {
    expect(filmVolume(ALL_ON)).toBe(1);
  });

  it('is muted with the sound switch off, whatever the volumes say', () => {
    expect(filmVolume({ ...ALL_ON, sound: false })).toBe(0);
  });

  it('follows the louder of music and effects', () => {
    const quietMusic = { ...ALL_ON, musicVolume: 20, effectsVolume: 50 };
    const quietEffects = { ...ALL_ON, musicVolume: 50, effectsVolume: 20 };

    expect(filmVolume(quietMusic)).toBe(0.25);
    expect(filmVolume(quietEffects)).toBe(0.25);
  });

  it('leaves out the one of the two that is switched off', () => {
    const noMusic = { ...ALL_ON, music: false, effectsVolume: 50 };

    expect(filmVolume(noMusic)).toBe(0.25);
  });

  it('is muted with music and effects both off', () => {
    expect(filmVolume({ ...ALL_ON, music: false, effects: false })).toBe(0);
  });
});
