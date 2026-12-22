module.exports = {
  displayName: 'feat-lazy-bacteria-wars-admin',
  preset: '../../../../jest.preset.cjs',
  setupFilesAfterEnv: ['<rootDir>/src/test-setup.ts'],
  // The cloud's project wiring (`@wolsok/feat-bacteria-cloud/provide`) loads
  // the Firebase SDK, which Jest cannot run; the specs fake `GameCloud`
  // instead.
  moduleNameMapper: {
    '^@wolsok/feat-bacteria-cloud/provide$':
      '<rootDir>/src/testing/provide-game-cloud.stub.ts',
  },
  coverageDirectory:
    '../../../../coverage/libs/features/lazy/bacteria-wars-admin',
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
