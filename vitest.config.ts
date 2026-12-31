import { defineConfig } from 'vitest/config';

/** Las pruebas guardan en memoria: nunca usan la base de `DATABASE_URL`. */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    env: { DATABASE_URL: '' },
  },
});
