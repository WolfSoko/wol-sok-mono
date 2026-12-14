import { LoadingWaveShader } from '@wolsok/loading-wave';
import { EXAMPLE_SHADERS } from './index';

/** the one place an example reads the time: 0 while the wave rests */
const MOTION_TIME =
  /float motionTime\(\) \{\s*return ws_wave > 0\.0 \? ws_time : 0\.0;\s*\}/;

describe('example shaders', () => {
  it('offers four, by name', () => {
    expect(EXAMPLE_SHADERS.map((example) => example.label)).toEqual([
      'Aurora',
      'Rainfall',
      'Fireflies',
      'Ink bloom',
    ]);
  });

  describe.each(
    EXAMPLE_SHADERS.map((example): [string, LoadingWaveShader] => [
      example.label,
      example.shader,
    ])
  )('%s', (_label, shader) => {
    it('defines wsShade and leaves version, uniforms and main to the lib', () => {
      expect(shader.fragment).toMatch(/\bvec4 wsShade\(vec2 point\)/);
      expect(shader.fragment).not.toMatch(/#version|\bvoid main\b/);
      expect(shader.fragment).not.toMatch(/\buniform\b[^;]*\bws_/);
    });

    it('is a plain literal, as one would paste it into the editor', () => {
      expect(shader.fragment).not.toContain('${');
    });

    it('rests without the time: ws_time only inside motionTime()', () => {
      expect(shader.fragment).toMatch(MOTION_TIME);
      expect(shader.fragment.match(/\bws_time\b/g)).toHaveLength(1);
    });
  });
});
