# react-hot-wire — Design Handoff

A high-performance React event bus delivered via context. Subscribers are wired
directly to a stable bus instance (no context value churn), with optional
selectors and last-value replay.

## Goals

- High throughput pub/sub for React apps (target ~1k events/sec sustained,
  with headroom; benchmark budget validates).
- Zero unintended re-renders: subscribers opt into render-coupling.
- First-class TypeScript via global event-map module augmentation.
- Usable from non-React code (services, workers, RxJS bridges).

## Public API (v1)

```ts
// Type registration (user code, module augmentation)
declare module 'react-hot-wire' {
  interface HotWireEvents {
    'user:login': { id: string };
    'cursor': { x: number; y: number };
  }
}

// Provider (scoped bus; nesting shadows parent; falls back to default root bus)
<HotWireProvider onError={(err, eventName) => report(err)}>
  <App />
</HotWireProvider>

// Hooks
const emit = useEmitter();                 // (name, payload) => void
useEvent('user:login', user => { ... });   // handler only; no re-render from lib
const u  = useEventValue('user:login');    // sticky last value, re-renders this component
const x  = useEventValue('cursor', p => p.x);                       // with selector
const xx = useEventValue('cursor', p => p.x, Object.is);            // + equality
const xn = useEventValue('cursor', p => p.x, Object.is, { replay: false }); // opt out of replay

// Escape hatches
const bus = useBus();                      // imperative inside React
import { rootBus } from 'react-hot-wire';  // imperative outside React
rootBus.emit('analytics:event', payload);
```

## Design decisions (resolved)

| Topic | Decision |
|---|---|
| API shape | Hook-based pub/sub (`useEvent`, `useEmitter`, `useEventValue`) |
| Throughput target | Moderate (~1k/sec) with batched re-renders, sync handler dispatch |
| Typing | Global `HotWireEvents` interface via module augmentation |
| Bus scoping | `<HotWireProvider>` scoped, with default root singleton fallback |
| Subscriber model | Both `useEvent` (handler-only) and `useEventValue` (state-coupled) |
| Selectors | `useEventValue(name, selector?, isEqual?)`, default `Object.is` |
| Replay | Sticky last-value by default; opt out via `{ replay: false }` |
| Emit timing | Sync handler dispatch; rely on React 18 automatic batching for setStates |
| Context shape | Stable bus ref in context; subscriptions via `useSyncExternalStore` |
| Wildcards | Not in v1 — exact match only (single `Map.get()` on dispatch) |
| Imperative API | Exposed: `useBus()` inside React, `rootBus`/`getBus()` outside |
| Errors | Caught per-handler, routed to `onError`, dispatch continues |
| SSR / RSC | Client-only; Provider/hooks marked `'use client'` |
| Build | tsup, dual ESM/CJS + `.d.ts`, React 18+ peer dep |
| Tests | Vitest + React Testing Library + tinybench with CI perf budgets |
| v1 scope | Core only — devtools, middleware, RxJS adapter deferred to v1.1+ |

## Internal architecture

- `Bus` class (plain JS, no React) holds:
  - `listeners: Map<string, Set<Handler>>`
  - `lastValues: Map<string, unknown>` (for replay)
  - `subscribe(name, fn) -> unsubscribe`
  - `emit(name, payload)`: stores last value, walks listener set, try/catch each handler, routes errors to `onError`
  - `getSnapshot(name)`, `subscribeSnapshot(name, cb)` for `useSyncExternalStore`
- React layer:
  - `HotWireProvider` creates one `Bus` via `useMemo`, stores in context. Context value is `{ bus }` — never changes.
  - Module-level `rootBus` is the implicit default when no provider mounted.
  - `useEvent(name, handler)`: stable ref-stored handler; `useEffect` subscribes/unsubscribes. No re-renders triggered by the lib.
  - `useEventValue(name, selector?, isEqual?, opts?)`: `useSyncExternalStore` against bus; selector applied on read; `isEqual` gates cached vs new selected value.
  - `useEmitter()`: returns `bus.emit` bound (stable identity).
  - `useBus()`: returns the `Bus` instance.

## Perf invariants to protect

1. Context value identity never changes after mount → no consumer re-renders from Provider.
2. `emit()` is O(N subscribers for that event), no map iteration beyond one `Map.get`.
3. `useEvent` subscribers cause zero library-driven re-renders.
4. `useEventValue` re-renders only when `isEqual(prev, next)` is false.
5. Handler thrown errors do not abort sibling handlers.

## Repository layout

```
react-hot-wire/
├── src/
│   ├── bus.ts                 # Bus class
│   ├── context.ts             # React context + rootBus
│   ├── HotWireProvider.tsx    # 'use client'
│   ├── hooks/
│   │   ├── useBus.ts
│   │   ├── useEmitter.ts
│   │   ├── useEvent.ts
│   │   └── useEventValue.ts
│   ├── types.ts               # HotWireEvents interface + helpers
│   └── index.ts               # public exports
├── test/                      # vitest + RTL
├── bench/                     # tinybench suites with budgets
├── package.json               # tsup build, exports map, peer react>=18
├── tsup.config.ts
├── vitest.config.ts
└── README.md
```

## Out of scope for v1 (revisit in v1.1+)

- Wildcard / namespace subscriptions (`'user:*'`, `'*'`)
- Devtools / inspector (`window.__HOTWIRE__`, console logger hook)
- Middleware pipeline (before/after emit interceptors)
- RxJS / Observable adapter
- SSR-seeded replay state via Provider prop
- Per-event priority routing through React scheduler

## Open questions for implementer

- Concrete tinybench budgets: propose `> 500k single-listener emits/sec` and
  `> 200k emits/sec at 1000 listeners` on a developer laptop, tunable in PR.
- Whether to expose `bus.clear()` / `bus.reset()` for tests — recommend yes,
  document as test-only.
- Whether replay cache is per-Provider (yes — lives on `Bus` instance) and
  cleared on unmount (yes, via Provider's effect cleanup).
