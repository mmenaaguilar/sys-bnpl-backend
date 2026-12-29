import { defineConfig } from 'vitest/config';

/** Repite todas las pruebas sobre PostgreSQL y suma las propias de la base. */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts', 'test/database/*.db-spec.ts'],
    globalSetup: './test/database/global-setup.ts',
    setupFiles: './test/database/setup.ts',
    maxWorkers: 4,
    testTimeout: 15_000,
  },
});
