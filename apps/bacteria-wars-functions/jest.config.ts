export default {
  displayName: 'bacteria-wars-functions',
  preset: '../../jest.preset.cjs',
  testEnvironment: 'node',
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
  moduleFileExtensions: ['ts', 'js'],
  // firebase-admin's Auth, which `main.spec.ts` loads, needs jose: ESM only.
  transformIgnorePatterns: ['node_modules/(?!jose/)'],
  coverageDirectory: '../../coverage/apps/bacteria-wars-functions',
  // Every source file counts, also one no spec imports; the fakes of
  // `src/testing/` are test code (#3480). The emulator config repeats the list.
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.spec.ts',
    '!src/**/*.emulator.ts',
    '!src/testing/**',
  ],
  // CI fails when coverage drops (`-c ci` collects it): the figures reached
  // in #3480, rounded down. Raise them with the coverage, never lower them.
  // The handlers' tests are the emulator specs, which gate their own run
  // (jest.emulator.config.ts); CI's table merges both.
  coverageThreshold: {
    global: { lines: 43, statements: 43, branches: 27, functions: 32 },
  },
};
