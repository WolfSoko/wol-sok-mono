import type { SoundSettings } from '@wolsok/feat-bacteria-sound';
import { filmVolume } from './film-volume';

/** The sound settings as plain values: the volumes from 0 to 1. */
interface SoundValues {
  readonly sound: boolean;
  readonly music: boolean;
  readonly musicVolume: number;
  readonly effects: boolean;
  readonly effectsVolume: number;
}

const ALL_ON: SoundValues = {
  sound: true,
  music: true,
  musicVolume: 1,
  effects: true,
  effectsVolume: 1,
};

/** The sound settings a film reads, with everything on unless told. */
function sound(values: Partial<SoundValues> = {}): SoundSettings {
  const all = { ...ALL_ON, ...values };
  return {
    sound: () => all.sound,
    music: () => all.music,
    musicVolume: () => all.musicVolume,
    effects: () => all.effects,
    effectsVolume: () => all.effectsVolume,
  };
}

describe('filmVolume', () => {
  it('plays at full volume with everything turned up', () => {
    expect(filmVolume(sound())).toBe(1);
  });

  it('is muted with the sound switch off, whatever the volumes say', () => {
    expect(filmVolume(sound({ sound: false }))).toBe(0);
  });

  it('follows the louder of music and effects', () => {
    const quietMusic = sound({ musicVolume: 0.2, effectsVolume: 0.5 });
    const quietEffects = sound({ musicVolume: 0.5, effectsVolume: 0.2 });

    expect(filmVolume(quietMusic)).toBe(0.25);
    expect(filmVolume(quietEffects)).toBe(0.25);
  });

  it('leaves out the one of the two that is switched off', () => {
    const noMusic = sound({ music: false, effectsVolume: 0.5 });

    expect(filmVolume(noMusic)).toBe(0.25);
  });

  it('is muted with music and effects both off', () => {
    expect(filmVolume(sound({ music: false, effects: false }))).toBe(0);
  });
});
