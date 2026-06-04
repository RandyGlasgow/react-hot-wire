// `'use client'` directive preservation:
//
// esbuild strips top-level string-literal directives from bundled outputs by
// design — even when supplied via `banner: { js: "'use client';" }`, esbuild
// re-parses the banner during the bundle pass, hits the "Module level
// directives cause errors when bundled" rule, warns, and strips it. The
// directive does not survive into `dist/`.
//
// Options considered:
//
//   1. `tsup-plugin-preserve-directives` — DOES NOT EXIST on npm
//      (verified via `npm view tsup-plugin-preserve-directives`, 404).
//   2. `esbuild-plugin-preserve-directives` (^0.0.11) — installs, but it
//      mutates `result.outputFiles` in `build.onEnd`. tsup writes to disk
//      through its own pipeline without populating `outputFiles`, so the
//      plugin's hook is a no-op and the directive never reaches `dist/`.
//      Confirmed empirically.
//   3. `banner: { js: "'use client';" }` — esbuild parses the banner before
//      bundling, emits the same warning, and the directive is dropped.
//   4. Post-build prepend via tsup's `onSuccess` callback — writes the
//      directive at the head of every emitted chunk after esbuild has
//      finished. Bypasses the bundler entirely; the directive is verbatim
//      in the published artifact.
//
// We picked option 4. v1's public surface is the Provider + four hooks +
// rootBus/Bus re-exports; every consumer imports from a client component,
// so marking the whole bundle is accurate. If a future phase wants a
// server-safe sub-entry, split the entries and only prepend on the client
// chunk.

import { defineConfig } from 'tsup';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const USE_CLIENT = "'use client';\n";

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  external: ['react', 'react-dom', 'use-sync-external-store'],
  treeshake: true,
  outExtension: ({ format }) => ({ js: format === 'cjs' ? '.cjs' : '.js' }),
  async onSuccess() {
    const distDir = path.resolve('dist');
    for (const file of ['index.js', 'index.cjs']) {
      const full = path.join(distDir, file);
      const body = await readFile(full, 'utf8').catch(() => null);
      if (body === null) continue;
      if (body.startsWith("'use client'") || body.startsWith('"use client"')) {
        continue;
      }
      await writeFile(full, USE_CLIENT + body, 'utf8');
    }
  },
});
