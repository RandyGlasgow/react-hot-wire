'use client';

// Handler-only subscription. Does NOT trigger a re-render in the host
// component — the latest handler is invoked imperatively from the bus.
//
// Implementation notes:
//   - `ref.current` is updated in useLayoutEffect so the dispatched handler
//     always sees the latest closure, without re-subscribing.
//   - Subscription effect deps are `[bus, name]` only; passing a fresh
//     handler identity every render must NOT cause unsubscribe/resubscribe.
//
// TODO(phase5): swap to typed event map (EventName / EventPayload<K>).

import { useEffect, useLayoutEffect, useRef } from 'react';
import { useBus } from './useBus';

export function useEvent<P = unknown>(
  name: string,
  handler: (payload: P) => void,
): void {
  const bus = useBus();
  const ref = useRef(handler);

  useLayoutEffect(() => {
    ref.current = handler;
  });

  useEffect(() => {
    return bus.on(name, (p) => {
      ref.current(p as P);
    });
  }, [bus, name]);
}
