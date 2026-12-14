// No Angular: the core is plain TypeScript over the browser's canvas APIs.
// jsdom gives the pointer input its DOM events; no spec needs a GPU.
module.exports = {
  displayName: 'feat-shared-fluid-sim',
  preset: '../../../jest.preset.cjs',
  testEnvironment: 'jsdom',
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
  moduleFileExtensions: ['ts', 'js', 'json'],
  coverageDirectory: '../../../coverage/libs/features/fluid-sim',
};
