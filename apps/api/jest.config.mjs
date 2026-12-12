import { serviceJestConfig } from '../../jest.service.mjs'

export default serviceJestConfig({
  // The process entry only starts the app; the test starts the same app through its factory
  coverageExclusions: ['src/main.ts']
})
