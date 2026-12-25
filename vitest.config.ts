import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts', 'tests/unit/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      // Coverage of src/core at 90% or more.
      include: ['src/core/**/*.ts'],
      exclude: ['src/core/**/*.test.ts', 'src/core/testing.ts'],
      thresholds: { lines: 90, statements: 90, functions: 90, branches: 90 },
      reporter: ['text-summary', 'text', 'html'],
    },
  },
});
