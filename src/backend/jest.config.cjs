/** @type {import('jest').Config} */
const shared = {
  testEnvironment: 'node',
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
};

const database = {
  ...shared,
  testTimeout: 30_000,
  globalSetup: '<rootDir>/test/integration/global-setup.cjs',
  setupFiles: ['<rootDir>/test/integration/load-test-env.cjs'],
  setupFilesAfterEnv: ['<rootDir>/test/integration/truncate-database.ts'],
};

module.exports = {
  passWithNoTests: true,
  projects: [
    {
      ...shared,
      displayName: 'unit',
      testMatch: ['<rootDir>/test/unit/**/*.spec.ts'],
    },
    {
      ...database,
      displayName: 'integration',
      testMatch: ['<rootDir>/test/integration/**/*.spec.ts'],
    },
    {
      ...database,
      displayName: 'concurrency',
      testMatch: ['<rootDir>/test/concurrency/**/*.spec.ts'],
    },
  ],
};
