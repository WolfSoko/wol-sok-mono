module.exports = {
  displayName: 'bacteria-game-remote',
  preset: '../../jest.preset.cjs',
  setupFilesAfterEnv: ['<rootDir>/src/test-setup.ts'],
  globals: {},
  coverageDirectory: '../../coverage/apps/bacteria-game-remote',
  // Every source file counts, also one no spec imports (#3480).
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.spec.ts',
    '!src/test-setup.ts',
    // Only the bootstrap call, which needs the page: the e2e specs run it.
    '!src/main.ts',
  ],
  // CI fails when coverage drops (`-c ci` collects it): the figures reached
  // in #3480, rounded down. Raise them with the coverage, never lower them.
  coverageThreshold: {
    global: { lines: 99, statements: 98, branches: 96, functions: 97 },
  },

  transform: {
    '^.+\\.(ts|mjs|js|html)$': [
      'jest-preset-angular',
      {
        tsconfig: '<rootDir>/tsconfig.spec.json',
        stringifyContentPathRegex: '\\.(html|svg)$',
      },
    ],
  },
  transformIgnorePatterns: ['node_modules/(?!.*\\.mjs$)'],
  snapshotSerializers: [
    'jest-preset-angular/build/serializers/no-ng-attributes',
    'jest-preset-angular/build/serializers/ng-snapshot',
    'jest-preset-angular/build/serializers/html-comment',
  ],
};
