# react-hot-wire — Phased Implementation Plan

Each phase is self-contained: a fresh agent should be able to open this file,
read the referenced phase, and execute. Source of truth for design decisions
is `HANDOFF.md` in this directory.

---

## Phase 0 — Documentation Discovery (CONSOLIDATED)

**Status:** completed. Findings below are the authoritative API allowlist for
this project. Do not invent APIs outside this list without re-running
discovery.

### Allowed APIs + Patterns

#### A. `useSyncExternalStore` (HIGH confidence)
- Source: https://react.dev/reference/react/useSyncExternalStore
- Signature:
  ```ts
  useSyncExternalStore(
    subscribe: (cb: () => void) => () => void,
    getSnapshot: () => T,
    getServerSnapshot?: () => T
  ): T
  ```
- **`subscribe` must have stable identity** (module-scope, `useCallback`, or
  bound bus method) — else React re-subscribes on every render.
- **`getSnapshot` must return same reference by `Object.is`** when data
  hasn't changed. Returning a fresh derived object every call triggers
  React's "snapshot should be cached" warning + infinite loops.
- For selectors: use **`useSyncExternalStoreWithSelector`** from
  `use-sync-external-store/with-selector`. Signature:
  ```ts
  useSyncExternalStoreWithSelector(subscribe, getSnapshot, getServerSnapshot, selector, isEqual?)
  ```
  This is the canonical pattern Redux/Zustand use. Add `use-sync-external-store`
  as a dependency.

#### B. tsup dual build (MEDIUM confidence — verify against current docs)
- `tsup.config.ts`:
  ```ts
  import { defineConfig } from 'tsup';
  export default defineConfig({
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: true,
    external: ['react', 'react-dom', 'use-sync-external-store'],
    treeshake: true,
  });
  ```
- `package.json` exports map:
  ```json
  {
    "main": "./dist/index.cjs",
    "module": "./dist/index.js",
    "types": "./dist/index.d.ts",
    "exports": {
      ".": {
        "types": "./dist/index.d.ts",
        "import": "./dist/index.js",
        "require": "./dist/index.cjs"
      }
    },
    "files": ["dist"],
    "peerDependencies": { "react": ">=18" }
  }
  ```

#### C. `'use client'` preservation (MEDIUM confidence)
- esbuild strips top-level directives by default.
- **Recommended:** add `tsup-plugin-preserve-directives` (or equivalent
  esbuild plugin); verify package exists and works with current tsup.
- **Fallback:** `banner: { js: "'use client';" }` in tsup config, but only
  if every entry is a client module. Since only `HotWireProvider.tsx` and
  the hook entrypoints need it, prefer the plugin. If unavailable, split
  into two entries.

#### D. Vitest + React Testing Library (MEDIUM confidence)
- `vitest.config.ts`:
  ```ts
  import { defineConfig } from 'vitest/config';
  export default defineConfig({
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./test/setup.ts'],
    },
  });
  ```
- `test/setup.ts`:
  ```ts
  import '@testing-library/jest-dom/vitest';
  import { cleanup } from '@testing-library/react';
  import { afterEach } from 'vitest';
  afterEach(() => cleanup());
  ```
- Dev deps: `vitest`, `jsdom`, `@testing-library/react`,
  `@testing-library/jest-dom`, `@types/react`, `@types/react-dom`,
  `react`, `react-dom`, `typescript`, `tsup`.

#### E. tinybench (MEDIUM confidence — verify result field names)
- API:
  ```ts
  import { Bench } from 'tinybench';
  const bench = new Bench({ time: 1000 });
  bench.add('label', () => { /* hot path */ });
  await bench.run();
  // bench.tasks[i].result.hz  → ops/sec
  ```
- Budget assertion in Vitest:
  ```ts
  expect(bench.tasks[0].result!.hz).toBeGreaterThan(500_000);
  ```

#### F. TypeScript module augmentation (HIGH confidence)
- Source: https://www.typescriptlang.org/docs/handbook/declaration-merging.html
- Library declares an exported empty interface, consumers augment via
  `declare module 'react-hot-wire'`. Precedent: `react-i18next`
  `CustomTypeOptions`, `styled-components` `DefaultTheme`.
- Library `src/types.ts`:
  ```ts
  export interface HotWireEvents {}
  export type EventName = keyof HotWireEvents extends never ? string : keyof HotWireEvents;
  export type EventPayload<K extends EventName> =
    HotWireEvents extends Record<K, infer P> ? P : unknown;
  ```

#### G. React 18 automatic batching (HIGH confidence)
- Source: https://react.dev/blog/2022/03/29/react-v18#new-feature-automatic-batching
- All `setState`s inside any synchronous sequence are batched, including
  those fired from non-React callbacks (timeouts, promises, native
  events). So `bus.emit()` walking a `Set<Handler>` and each handler
  calling `setState` produces a single batched render. Confirmed safe.
- Anti-pattern: `flushSync()` inside an emit handler will break batching.
  Document.

### Anti-patterns to avoid (grep guards in final phase)

- `setState` driven by `useEffect` watching emitted payloads (don't —
  use `useSyncExternalStore`).
- Putting payloads in the context value (causes tree-wide re-renders).
- Calling `getSnapshot` and returning a fresh object/array every call.
- `flushSync` inside emit handlers.
- Wildcard or pattern matching on event names (out of v1 scope).
- Async `emit` (no `emitAsync`, no priority routing — out of v1).

---

## Phase 1 — Repo Scaffolding & Tooling

### What to implement
1. `package.json` with:
   - `name`: `react-hot-wire`
   - `version`: `0.1.0`
   - Scripts: `build` (tsup), `dev` (tsup --watch), `test` (vitest run),
     `test:watch` (vitest), `bench` (vitest run bench), `typecheck`
     (`tsc --noEmit`), `lint` (optional, prettier check).
   - `peerDependencies`: `{ "react": ">=18" }`
   - `dependencies`: `{ "use-sync-external-store": "^1.2.0" }`
   - `devDependencies`: tsup, vitest, jsdom, @testing-library/react,
     @testing-library/jest-dom, tinybench, typescript, @types/react,
     @types/react-dom, react, react-dom.
   - `exports` map per Phase 0 §B.
2. `tsconfig.json` — strict, target ES2020, jsx `react-jsx`, moduleResolution
   `Bundler`, declaration true, `lib: ["ES2020", "DOM"]`.
3. `tsup.config.ts` per Phase 0 §B. Add `tsup-plugin-preserve-directives`
   if it installs cleanly; otherwise use a separate client entry with banner.
4. `vitest.config.ts` + `test/setup.ts` per Phase 0 §D.
5. `.gitignore` — `node_modules`, `dist`, `coverage`, `.vitest`.
6. `src/index.ts` — empty stub (filled in later phases).

### Verification checklist
- `pnpm install` (or npm/yarn) succeeds with no peer warnings.
- `pnpm build` produces `dist/index.js`, `dist/index.cjs`, `dist/index.d.ts`.
- `pnpm typecheck` passes on the empty stub.
- `pnpm test` runs (zero tests is fine).

### Anti-pattern guards
- Do **not** add `react` to `dependencies` — peer only.
- Do **not** ship source maps to npm without inspecting size; keep `sourcemap: true` but ensure `files` only includes `dist`.

---

## Phase 2 — `Bus` core (framework-agnostic)

### What to implement
`src/bus.ts` — a plain TypeScript class with no React imports.

API:
```ts
type Handler<T = unknown> = (payload: T) => void;
type ErrorHandler = (err: unknown, eventName: string) => void;

export class Bus {
  constructor(opts?: { onError?: ErrorHandler });
  emit(name: string, payload: unknown): void;
  on(name: string, handler: Handler): () => void;     // returns unsubscribe
  getLast(name: string): unknown | undefined;
  hasLast(name: string): boolean;
  // For useSyncExternalStore integration:
  subscribe(name: string, cb: () => void): () => void;
  getSnapshot(name: string): unknown | undefined;
  // Test-only helpers
  clear(): void;
}
```

Implementation requirements:
- `listeners: Map<string, Set<Handler>>` lazily allocated.
- `lastValues: Map<string, unknown>` — populated on every emit.
- `emit` walks the listener set with `try/catch` per handler; on throw,
  calls `onError(err, name)`; default `onError` is `console.error`.
- `on` returns an idempotent unsubscribe (safe to call twice).
- `subscribe` for `useSyncExternalStore` is **separate** from `on` —
  it notifies on every emit of `name` so React reads a new snapshot.
- `getSnapshot(name)` returns the **same reference** that was emitted
  last (don't wrap, don't clone) — `Object.is` stability is critical.

### Verification checklist
- `test/bus.test.ts`:
  - Emit fires all registered handlers.
  - Unsubscribe stops future delivery and removes from set.
  - Thrown handler doesn't block siblings; `onError` invoked with
    `(err, name)`.
  - `getLast` returns last payload by reference identity.
  - `subscribe` callback fires on emit; unsubscribe stops it.
  - Two `emit`s with same payload reference → `getSnapshot` returns
    `Object.is`-equal value across calls.
- `pnpm typecheck` clean.

### Anti-pattern guards
- No async / `queueMicrotask` inside `emit`.
- No wildcard expansion.
- Do not clone payloads — pass through.
- Do not catch errors silently — always route to `onError`.

---

## Phase 3 — React Provider + Context + `rootBus`

### What to implement
1. `src/context.ts`:
   - Module-level `rootBus = new Bus()`.
   - `BusContext = createContext<Bus>(rootBus)` — default is rootBus so
     hooks work without a provider.
2. `src/HotWireProvider.tsx`:
   - First line: `'use client';` (literal, not comment).
   - Props: `{ children, onError? }`.
   - `useMemo(() => new Bus({ onError }), [onError])` — context value is
     the bus instance itself, never changes within a Provider's lifetime.
   - On unmount, call `bus.clear()` via effect cleanup.
3. Export both `rootBus` and `HotWireProvider` from `src/index.ts`.

### Verification checklist
- `test/provider.test.tsx`:
  - Rendering `<HotWireProvider>` does not throw.
  - Nested providers expose different bus instances via `useBus()`
    (tested in Phase 4 once `useBus` exists — leave a TODO if needed).
  - `onError` prop is invoked when a subscribed handler throws.
- After build, `dist/index.js` (or the dedicated client chunk)
  contains the literal `'use client';` directive — grep check.

### Anti-pattern guards
- Do **not** include payload state in the context value.
- Do **not** recreate the Bus on every render — must be memoized.
- Do **not** drop `'use client'` directive (verify it survives build).

---

## Phase 4 — Hooks

### What to implement
Five hook files under `src/hooks/`, each `'use client'` at the top.

1. `useBus.ts`
   ```ts
   export function useBus(): Bus { return useContext(BusContext); }
   ```

2. `useEmitter.ts`
   ```ts
   export function useEmitter() {
     const bus = useBus();
     // bus.emit is a stable method reference on the instance
     return useCallback(
       <K extends EventName>(name: K, payload: EventPayload<K>) => bus.emit(name, payload),
       [bus]
     );
   }
   ```

3. `useEvent.ts` — handler-only subscription, **no re-render from this hook**.
   ```ts
   export function useEvent<K extends EventName>(
     name: K,
     handler: (payload: EventPayload<K>) => void,
   ): void {
     const bus = useBus();
     const ref = useRef(handler);
     useLayoutEffect(() => { ref.current = handler; });
     useEffect(() => {
       return bus.on(name, (p) => ref.current(p as EventPayload<K>));
     }, [bus, name]);
   }
   ```

4. `useEventValue.ts` — state-coupled subscription using
   `useSyncExternalStoreWithSelector`.
   ```ts
   import { useSyncExternalStoreWithSelector } from 'use-sync-external-store/with-selector';

   export function useEventValue<K extends EventName, S = EventPayload<K>>(
     name: K,
     selector: (payload: EventPayload<K> | undefined) => S = (p) => p as S,
     isEqual: (a: S, b: S) => boolean = Object.is,
     opts: { replay?: boolean } = {}
   ): S {
     const bus = useBus();
     const { replay = true } = opts;

     const subscribe = useCallback((cb: () => void) => bus.subscribe(name, cb), [bus, name]);
     const getSnapshot = useCallback(() => {
       if (!replay && !bus.hasLast(name)) return undefined;
       return bus.getSnapshot(name) as EventPayload<K> | undefined;
     }, [bus, name, replay]);
     // SSR: return undefined (client-only library, but keep harmless)
     const getServer = getSnapshot;

     return useSyncExternalStoreWithSelector(
       subscribe,
       getSnapshot,
       getServer,
       selector as (p: unknown) => S,
       isEqual,
     );
   }
   ```

### Verification checklist
- `test/hooks.test.tsx`:
  - `useEmitter` returns a function; emit triggers handler.
  - `useEvent` handler called on emit; never causes the host component
    to re-render (assert with a render counter).
  - `useEvent` handler ref updates without re-subscribing.
  - `useEventValue` returns last payload after mount (replay path).
  - `useEventValue({ replay: false })` returns `undefined` until next emit.
  - `useEventValue` with selector only re-renders when selected slice
    changes per `isEqual`.
  - Unmount removes subscriber from bus.
- Run `pnpm typecheck` — module augmentation test fixture should compile.

### Anti-pattern guards
- Do **not** call `setState` inside `useEvent` from the library itself.
- Do **not** put selector application inside `getSnapshot` — that breaks
  the `Object.is` cache rule (use `useSyncExternalStoreWithSelector`).
- Do **not** re-subscribe on handler identity change — keep `subscribe`
  dep array stable (`[bus, name]` only).

---

## Phase 5 — Public Types & Exports

### What to implement
1. `src/types.ts` per Phase 0 §F. Export `HotWireEvents`, `EventName`,
   `EventPayload`.
2. `src/index.ts` — full public surface:
   ```ts
   export { HotWireProvider } from './HotWireProvider';
   export { rootBus } from './context';
   export { Bus } from './bus';
   export { useBus } from './hooks/useBus';
   export { useEmitter } from './hooks/useEmitter';
   export { useEvent } from './hooks/useEvent';
   export { useEventValue } from './hooks/useEventValue';
   export type { HotWireEvents, EventName, EventPayload } from './types';
   ```
3. Add a `test/types.test-d.ts` (or use `tsd` / inline `// @ts-expect-error`)
   that:
   - Declares a fake augmentation in a fixture and asserts `emit`,
     `useEvent`, `useEventValue` are typed correctly.
   - Asserts wrong payload type produces a compile error.

### Verification checklist
- `pnpm build` produces a `.d.ts` that includes `HotWireEvents` as an
  exported interface (grep `dist/index.d.ts`).
- Type fixture compiles when augmentation is present.

### Anti-pattern guards
- Do **not** export `BusContext` directly — consumers should use `useBus`.
- Do **not** export internal helpers from hooks files via barrel.

---

## Phase 6 — Benchmark Suite with CI Budgets

### What to implement
1. `bench/emit.bench.ts` — Vitest test that uses tinybench.
2. Required benchmarks + budgets (tune in PR; these are starting points):
   - `emit, 1 listener`: > 1,000,000 ops/sec
   - `emit, 100 listeners`: > 500,000 ops/sec
   - `emit, 1000 listeners`: > 200,000 ops/sec
   - `subscribe + unsubscribe churn`: > 500,000 ops/sec
3. Use the Vitest-as-budget pattern from Phase 0 §E so `pnpm test`
   catches regressions in CI.

### Verification checklist
- Bench tests pass on a developer laptop.
- README documents budgets and how to re-tune.

### Anti-pattern guards
- Do not run benchmarks inside `jsdom` — set `environment: 'node'`
  for the bench file via a per-file directive
  (`// @vitest-environment node`).
- Do not gate budgets so tight they flake on CI runners — give 30%
  headroom from observed laptop numbers.

---

## Phase 7 — README & Final Verification

### What to implement
1. `README.md` covering:
   - Install (`npm i react-hot-wire`).
   - Quick start: Provider + 3 hooks.
   - Typed events via module augmentation (Phase 0 §F snippet).
   - Selector / replay / equality knobs.
   - Imperative usage (`rootBus`, `useBus`).
   - Perf characteristics + how to run benches.
   - Caveats: client-only (`'use client'`), no wildcards, no async emit,
     `flushSync` inside handlers breaks batching.

### Verification checklist — run all of these
- `pnpm build && pnpm test && pnpm typecheck` — all green.
- `grep -R "flushSync" src/` — empty.
- `grep -R "wildcard\|'\\*'" src/` — empty.
- `grep -R "queueMicrotask\|emitAsync" src/` — empty.
- `head -1 dist/index.js` (or the client chunk) — contains
  `'use client';`.
- `pnpm pack` — inspect tarball; only `dist/`, `package.json`,
  `README.md` included.
- Manually augment in a scratch consumer project; verify typed `emit`
  and `useEventValue` selector flow end-to-end.

### Anti-pattern guards (final sweep)
- Re-read `HANDOFF.md` "Perf invariants" section and verify each one
  with a test or grep.
- No `useEffect` watching payloads to drive `setState` — all reactive
  reads go through `useSyncExternalStore`.

---

## Notes for the executing agent

- Treat `HANDOFF.md` as the spec; `PLAN.md` as the recipe.
- If a Phase 0 finding turns out wrong in practice (e.g.,
  `tsup-plugin-preserve-directives` package is missing or broken),
  pause and re-run discovery for that one item — don't invent an
  alternative.
- Each phase ends with a green `pnpm test` and `pnpm typecheck`.
  Don't move to the next phase with a red bar.
- Commit at phase boundaries. Suggested messages: `phase N: <topic>`.
