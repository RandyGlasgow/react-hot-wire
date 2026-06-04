# react-hot-wire

A high-performance React event bus delivered via context. Subscribers wire
directly to a stable `Bus` instance — no context value churn — with optional
selectors, last-value replay, and full TypeScript event-map typing.

- Sync handler dispatch, batched re-renders via React 18 automatic batching
- Zero unintended re-renders — components opt into render-coupling
- First-class typing via module augmentation
- Usable from non-React code (services, workers, RxJS bridges)

## Install

```sh
npm i react-hot-wire
```

Peer dep: `react >= 18`.

## Quick start

```tsx
import { HotWireProvider, useEmitter, useEvent, useEventValue } from 'react-hot-wire';

function App() {
  return (
    <HotWireProvider onError={(err, name) => console.error(name, err)}>
      <Login />
      <Status />
    </HotWireProvider>
  );
}

function Login() {
  const emit = useEmitter();
  return <button onClick={() => emit('user:login', { id: 'u1' })}>Sign in</button>;
}

function Status() {
  // Sticky last value — replays on mount if an event has fired
  const user = useEventValue('user:login');

  // Handler-only — does NOT cause this component to re-render
  useEvent('user:login', (u) => console.log('logged in', u));

  return <div>{user ? `Hi ${user.id}` : 'signed out'}</div>;
}
```

A `<HotWireProvider>` is optional. Without one, hooks fall back to the module-level
`rootBus` singleton.

## Typed events

Augment the `HotWireEvents` interface anywhere in your app (e.g. `src/events.d.ts`):

```ts
declare module 'react-hot-wire' {
  interface HotWireEvents {
    'user:login': { id: string };
    'cursor': { x: number; y: number };
  }
}
```

After augmentation, `emit`, `useEvent`, and `useEventValue` are fully typed:

```ts
emit('user:login', { id: 'u1' });           // ok
emit('user:login', { id: 1 });              // type error: id must be string
emit('unknown:event', {});                  // type error: not in HotWireEvents

useEvent('cursor', (p) => p.x.toFixed(2));  // p inferred as { x: number; y: number }
```

Without an augmentation, event names fall back to `string` and payloads to `unknown`.

## `useEventValue` knobs

```ts
const cur  = useEventValue('cursor');                                    // full payload
const x    = useEventValue('cursor', (p) => p?.x);                       // selector
const xEq  = useEventValue('cursor', (p) => p?.x, Object.is);            // equality fn
const xNoR = useEventValue('cursor', (p) => p?.x, Object.is, { replay: false });
```

- **selector** — applied via `useSyncExternalStoreWithSelector`; component only
  re-renders when the selected slice changes per `isEqual`.
- **isEqual** — defaults to `Object.is`. Use a shallow/deep compare when selecting
  derived objects.
- **`{ replay: false }`** — opt out of last-value replay; returns `undefined` until
  the next emit after mount.

## Imperative usage

Inside React:

```ts
import { useBus } from 'react-hot-wire';
const bus = useBus();
bus.emit('analytics:event', { kind: 'page-view' });
```

Outside React (services, workers, non-component code):

```ts
import { rootBus } from 'react-hot-wire';
rootBus.emit('analytics:event', { kind: 'page-view' });
rootBus.on('analytics:event', (p) => fetch('/log', { method: 'POST', body: JSON.stringify(p) }));
```

The exported `Bus` class is also available for advanced cases (testing,
isolated buses):

```ts
import { Bus } from 'react-hot-wire';
const bus = new Bus({ onError: (err, name) => console.error(name, err) });
```

## Performance

Sync emit dispatch is `O(N subscribers)` for a single event name — one `Map.get`
and one `Set` walk per emit. Observed throughput on a dev laptop (Apple Silicon):

| Benchmark                       | Observed       | CI budget       |
|---------------------------------|----------------|-----------------|
| `emit`, 1 listener              | ~24M ops/sec   | > 1,000,000 hz  |
| `emit`, 100 listeners           | ~4M ops/sec    | > 500,000 hz    |
| `emit`, 1000 listeners          | ~425K ops/sec  | > 200,000 hz    |
| `subscribe` + `unsubscribe` churn | ~11M ops/sec | > 500,000 hz    |

Re-tune budgets in `bench/emit.bench.ts`. Run the bench suite:

```sh
npm run bench
```

(or just `npm test` — benches are Vitest tests with budget assertions, so they
run with the regular suite.)

## Caveats

- **Client-only.** `HotWireProvider` and the hooks are marked `'use client';`.
  There is no Server Component support and no SSR-seeded replay state in v1.
- **No wildcards / pattern matching.** Subscriptions match event names exactly
  (single `Map.get` on dispatch). `'user:*'` and `'*'` are deferred to v1.1+.
- **No async emit.** `emit()` walks handlers synchronously in the calling tick.
  There is no `emitAsync`, no `queueMicrotask`, and no priority routing.
- **`flushSync` inside an emit handler breaks batching.** All `setState`s inside
  emit handlers are batched by React 18 automatic batching into a single render.
  Calling `flushSync()` from inside a handler defeats that — avoid it.
- **No RSC support.** This is a client-side library.

## License

MIT
