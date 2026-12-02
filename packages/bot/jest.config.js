// Jest of packages/bot (stack §4): ts-jest, Istanbul coverage held to the coverage gate of the profile file.
const { coverageGate } = require('../../harness-profile.json')

/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }] },
  // The sources are a root too, so that a file no test imports still counts in the coverage
  roots: ['<rootDir>/src', '<rootDir>/test'],
  testMatch: ['**/*.test.ts'],
  clearMocks: true,
  // The file crawler of Node is enough for one package, and needs no Watchman installed on the machine
  watchman: false,
  collectCoverageFrom: [
    'src/**/*.ts',
    // The composition root only wires the layers together; the test that starts and stops the process covers it
    '!src/main.ts',
    // Declarations hold types only, with no code to run
    '!src/**/*.d.ts'
  ],
  coverageReporters: ['json', 'json-summary', 'text-summary'],
  coverageThreshold: { global: coverageGate }
}
