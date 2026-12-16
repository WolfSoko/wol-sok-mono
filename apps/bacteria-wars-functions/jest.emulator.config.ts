/**
 * The specs that need the Firestore emulator (`test-emulator`): the
 * functions' handlers against a real Firestore, transactions and all.
 */
export default {
  displayName: 'bacteria-wars-functions-emulator',
  preset: '../../jest.preset.cjs',
  testEnvironment: 'node',
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
  moduleFileExtensions: ['ts', 'js'],
  testMatch: ['<rootDir>/src/**/*.emulator.ts'],
  // One Firestore for all: the specs clear it between them.
  maxWorkers: 1,
  // Every step is a round trip to the emulator, and transactions that
  // contend back off and retry: a spec of two slices at once takes 3 s on
  // a laptop, and more on a busy CI worker than Jest's 5 s default.
  testTimeout: 30_000,
  // The handlers' real tests, so their coverage counts (#3480): `test-emulator`
  // runs them with `--coverage`, a run of some specs by hand without it, so
  // the threshold below does not fail it. The report lands beside the unit
  // run's folder, not inside it, which a cache restore of `test` replaces;
  // CI's table (tools/ci/coverage-summary.mjs) merges both.
  // The list of jest.config.ts: Jest loads this file as native ESM, where an
  // import of it would need the `.ts` extension tsconfig.spec.json refuses.
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.spec.ts',
    '!src/**/*.emulator.ts',
    '!src/testing/**',
  ],
  coverageDirectory: '../../coverage/emulator/apps/bacteria-wars-functions',
  // The figures the whole run reached in #3480, rounded down; raise them
  // with the coverage, never lower them.
  coverageThreshold: {
    global: { lines: 81, statements: 81, branches: 76, functions: 78 },
  },
};
