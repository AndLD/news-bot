// The end-to-end tests of packages/bot (stack §4), run by the e2e command after the build: each spec starts the built process against the stub
// servers of test/support/stubs and the MongoDB container of the integration tests. They count in no coverage, so `test` and `test:coverage`
// leave them out.
/** @type {import('jest').Config} */
module.exports = {
  displayName: 'e2e',
  testEnvironment: 'node',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }] },
  watchman: false,
  roots: ['<rootDir>/test/e2e'],
  testMatch: ['**/*.test.ts'],
  // The same MongoDB container as the integration tests, one database per worker (test/integration/support/test-database.ts)
  globalSetup: '<rootDir>/test/integration/support/global-setup.ts',
  globalTeardown: '<rootDir>/test/integration/support/global-teardown.ts',
  // A spec waits for a process to start, poll and stop
  testTimeout: 60000
}
