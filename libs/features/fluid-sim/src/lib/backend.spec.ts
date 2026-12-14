import { backendLabel, backendOrder, FluidUnsupportedError } from './backend';

describe('backend choice', () => {
  it('tries WebGPU before WebGL2 on auto', () => {
    expect(backendOrder('auto')).toEqual(['webgpu', 'webgl2']);
  });

  it('tries only the forced backend', () => {
    expect(backendOrder('webgl2')).toEqual(['webgl2']);
    expect(backendOrder('webgpu')).toEqual(['webgpu']);
  });

  it('names the backends', () => {
    expect(backendLabel('webgpu')).toBe('WebGPU');
    expect(backendLabel('webgl2')).toBe('WebGL2');
  });

  it('tells why nothing runs', () => {
    const error = new FluidUnsupportedError([
      new Error('no gpu'),
      new Error('no float'),
    ]);
    expect(error.message).toContain('no gpu; no float');
    expect(error.name).toBe('FluidUnsupportedError');
  });
});
