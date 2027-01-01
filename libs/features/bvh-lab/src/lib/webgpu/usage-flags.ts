/**
 * The WebGPU bits this renderer needs, as the specification numbers them:
 * TypeScript's DOM library types the interfaces but declares none of the
 * browser's `GPUBufferUsage`, `GPUMapMode` and `GPUShaderStage` globals.
 */
export const BUFFER_USAGE = {
  MAP_READ: 0x1,
  COPY_SRC: 0x4,
  COPY_DST: 0x8,
  UNIFORM: 0x40,
  STORAGE: 0x80,
  QUERY_RESOLVE: 0x200,
} as const;
export const MAP_READ_MODE = 0x1;
