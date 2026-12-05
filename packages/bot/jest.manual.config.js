// The manual tests of packages/bot: they call the real services with the owner's keys, so no CI job and no coverage runs them. The labelled
// fixture of the selection (task 3.4) is one; run them with `npm run test:manual`.
/** @type {import('jest').Config} */
module.exports = {
  displayName: 'manual',
  testEnvironment: 'node',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }] },
  watchman: false,
  roots: ['<rootDir>/test/manual'],
  testMatch: ['**/*.test.ts'],
  // One request to the model, which may wait on its rate limit
  testTimeout: 120000
}
