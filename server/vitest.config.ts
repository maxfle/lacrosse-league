import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Only the TypeScript sources: a stale compiled copy in dist/ must never be picked up as tests.
  test: { include: ['src/**/*.test.ts'] },
});
