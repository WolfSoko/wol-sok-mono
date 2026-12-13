/**
 * The WebGPU usage and stage bits, as the specification numbers them.
 * TypeScript's DOM library types the WebGPU interfaces but declares none
 * of the browser's `GPUBufferUsage`, `GPUTextureUsage` and
 * `GPUShaderStage` globals, so the backend names the bits it needs here.
 */
export const BUFFER_USAGE = { COPY_DST: 0x8, UNIFORM: 0x40 } as const;
export const TEXTURE_USAGE = {
  TEXTURE_BINDING: 0x4,
  STORAGE_BINDING: 0x8,
} as const;
export const SHADER_STAGE = { COMPUTE: 0x4 } as const;
