import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Only the TypeScript sources: a stale compiled copy in dist/ must never be picked up as tests.
    include: ['src/**/*.test.ts'],
    // Placeholders so the app can be built in tests (e.g. in CI, which has no .env). Not real secrets.
    env: {
      JWT_SECRET: 'test-only-secret',
      GOOGLE_CLIENT_ID: 'test-client-id',
      GOOGLE_CLIENT_SECRET: 'test-client-secret',
      GOOGLE_CALLBACK_URL: 'http://localhost:4000/api/auth/google/callback',
    },
  },
});
