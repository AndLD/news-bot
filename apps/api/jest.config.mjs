import { serviceJestConfig } from '../../jest.service.mjs'

export default serviceJestConfig({
  // The process entry only starts the app; the test starts the same app through its factory
  coverageExclusions: ['src/main.ts'],
  // One PostgreSQL container for the run, for the integration tests of the routes that reach the store
  globalSetup: '<rootDir>/test/integration/support/global-setup.ts',
  globalTeardown: '<rootDir>/test/integration/support/global-teardown.ts'
})
