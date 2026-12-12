import { FLUID_KERNELS } from './kernel-graph';
import { WEBGL2_DISPLAY_SHADER, WEBGL2_KERNEL_SHADERS } from './webgl2/shaders';
import { WEBGPU_DISPLAY_SHADER, WEBGPU_KERNEL_SHADERS } from './webgpu/shaders';

describe('backend shaders', () => {
  it.each(FLUID_KERNELS)(
    'both backends have a shader for the %s kernel',
    (kernel) => {
      expect(WEBGL2_KERNEL_SHADERS[kernel].startsWith('#version 300 es')).toBe(
        true
      );
      expect(WEBGL2_KERNEL_SHADERS[kernel]).toContain('void main()');
      expect(WEBGPU_KERNEL_SHADERS[kernel]).toContain('fn main(');
      expect(WEBGPU_KERNEL_SHADERS[kernel]).toContain(
        'fn cell(p: vec2i) -> vec4f'
      );
    }
  );

  it('has no shader for a kernel the graph does not know', () => {
    expect(Object.keys(WEBGL2_KERNEL_SHADERS).sort()).toEqual(
      [...FLUID_KERNELS].sort()
    );
    expect(Object.keys(WEBGPU_KERNEL_SHADERS).sort()).toEqual(
      [...FLUID_KERNELS].sort()
    );
  });

  it('draws with the same display settings on both backends', () => {
    for (const setting of ['Background', 'Brightness', 'Shading', 'DyeTexel']) {
      expect(WEBGL2_DISPLAY_SHADER).toContain(`u${setting}`);
      expect(WEBGPU_DISPLAY_SHADER.toLowerCase()).toContain(
        setting.toLowerCase()
      );
    }
  });
});
