// Type-level fixture. This file is included by `tsc --noEmit` (the tsconfig
// `include` covers `test/`), so any type error here breaks `npm run typecheck`.
// We use `// @ts-expect-error` to *positively* assert that wrong usages fail.
//
// We augment the *local* `../src/types` module rather than the published
// `react-hot-wire` package name, because internal imports below resolve to
// `../src/*` paths in this repo. Module augmentation must target the exact
// resolved module identifier.

import type { EventName, EventPayload } from '../src/types';
import type { useEmitter, useEvent, useEventValue } from '../src';

declare module '../src/types' {
  interface HotWireEvents {
    'user:login': { id: string };
    'cart:add': { sku: string; qty: number };
    ping: void;
  }
}

// --- EventName narrows to the augmented keys ---
type _EventNameIsUnion = EventName;
// Assignable from a known key:
const _k1: EventName = 'user:login';
// Assignable from another known key:
const _k2: EventName = 'cart:add';
// Unknown literal must NOT be assignable.
// @ts-expect-error unknown event name
const _kBad: EventName = 'nope:nope';

// --- EventPayload<K> resolves to the augmented payload ---
type LoginPayload = EventPayload<'user:login'>;
const _p: LoginPayload = { id: 'abc' };
// @ts-expect-error wrong field type
const _pBad: LoginPayload = { id: 123 };

// --- useEmitter: correct payload typechecks; wrong payload errors ---
declare const emit: ReturnType<typeof useEmitter>;
emit('user:login', { id: 'abc' });
emit('cart:add', { sku: 'SKU1', qty: 2 });
// @ts-expect-error id should be string, not number
emit('user:login', { id: 123 });
// @ts-expect-error missing required field 'qty'
emit('cart:add', { sku: 'SKU1' });
// @ts-expect-error unknown event name
emit('not-an-event', { whatever: true });

// --- useEvent: handler payload is the augmented type ---
declare const ev: typeof useEvent;
ev('user:login', (payload) => {
  const id: string = payload.id;
  void id;
});
// @ts-expect-error payload.id is string, not number
ev('user:login', (payload: { id: number }) => {
  void payload;
});

// --- useEventValue: default return is EventPayload<K> | undefined ---
declare const uev: typeof useEventValue;
const v1 = uev('user:login');
// v1 should be { id: string } | undefined
const _v1ok: { id: string } | undefined = v1;
void _v1ok;

// With a selector, return type follows the selector.
const v2 = uev('user:login', (p) => p?.id ?? '');
const _v2ok: string = v2;
void _v2ok;

// @ts-expect-error wrong field on selector input
const v3 = uev('user:login', (p) => p?.nope ?? '');
void v3;

export {};
