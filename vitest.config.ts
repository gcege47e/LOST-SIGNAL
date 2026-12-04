import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 25_000,
    hookTimeout: 45_000,
    pool: 'forks',
  },
});
