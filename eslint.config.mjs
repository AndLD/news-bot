// The lint rules of the project (stack §3): typed public boundaries, no `any`, no `console` (the logger is injected), Prettier owns the layout.
import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  // The vendored framework is linted where it comes from; the build and coverage output are generated
  // .claude/ holds the agent runtime's settings and its session worktrees (full copies of the repository), never code of the project
  { ignores: ['harness/**', '.claude/**', '**/dist/**', '**/coverage/**', '**/node_modules/**'] },
  js.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname }
    },
    rules: {
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/explicit-function-return-type': ['error', { allowExpressions: true }],
      '@typescript-eslint/no-explicit-any': 'error'
    }
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: { globals: globals.node }
  },
  {
    // Nest's modules are classes whose whole content is their decorator
    files: ['{apps,packages}/**/*.ts'],
    rules: { '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }] }
  },
  { rules: { 'no-console': 'error' } },
  prettier
)
