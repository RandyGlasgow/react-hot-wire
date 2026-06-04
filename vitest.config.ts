import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./test/setup.ts'],
    // Default include is **/*.{test,spec}.?(c|m)[jt]s?(x) — add .bench.ts so
    // bench files run under `npm test` and their budget assertions gate CI.
    include: [
      '**/*.{test,spec}.?(c|m)[jt]s?(x)',
      '**/*.bench.ts',
    ],
    // Bench files override the env per-file with `// @vitest-environment
    // node`; the longer timeout below covers their tinybench run.
    testTimeout: 30_000,
  },
});
