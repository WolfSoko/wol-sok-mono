// No Angular: the core is plain TypeScript over typed arrays and the canvas APIs.
// The WebAssembly specs run the committed module; no spec needs a GPU.
module.exports = {
  displayName: 'feat-shared-bvh-lab',
  preset: '../../../jest.preset.cjs',
  testEnvironment: 'jsdom',
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
  moduleFileExtensions: ['ts', 'js', 'json'],
  coverageDirectory: '../../../coverage/libs/features/bvh-lab',
};
