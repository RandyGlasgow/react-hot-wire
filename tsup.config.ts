import { defineConfig } from 'tsup';

// TODO (Phase 3): `'use client'` directive preservation.
// Current scaffolding has no source files with `'use client'` yet.
// When Phase 3 introduces HotWireProvider.tsx and the hook files with
// `'use client'` at the top, install `tsup-plugin-preserve-directives`
// (or an equivalent esbuild plugin) and wire it into `plugins` below.
// If that plugin is unavailable, fall back to splitting client modules
// into a separate entry with `banner: { js: "'use client';" }`.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  external: ['react', 'react-dom', 'use-sync-external-store'],
  treeshake: true,
  outExtension: ({ format }) => ({ js: format === 'cjs' ? '.cjs' : '.js' }),
});
