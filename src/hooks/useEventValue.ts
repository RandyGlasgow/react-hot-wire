'use client';

// State-coupled subscription using useSyncExternalStoreWithSelector.
//
// Critical invariants:
//   - subscribe identity is stable across renders that don't change [bus,name]
//     (else React re-subscribes every render).
//   - getSnapshot returns the *raw* lastValue reference from the bus — no
//     wrapping, no fresh objects — so Object.is dedupe works.
//   - Selector application lives INSIDE useSyncExternalStoreWithSelector, not
//     inside getSnapshot. Re-render only happens when isEqual(prev, next)
//     reports a change on the selected slice.
//   - When opts.replay === false and the bus has no last value for this
//     event, getSnapshot returns undefined; once an emit lands, the normal
//     getSnapshot path takes over (the stored lastValue).

import { useCallback } from 'react';
import { useSyncExternalStoreWithSelector } from 'use-sync-external-store/with-selector';
import type { EventName, EventPayload } from '../types';
import { useBus } from './useBus';

export interface UseEventValueOptions {
  replay?: boolean;
}

export function useEventValue<
  K extends EventName,
  S = EventPayload<K> | undefined,
>(
  name: K,
  selector: (payload: EventPayload<K> | undefined) => S = (p) =>
    p as unknown as S,
  isEqual: (a: S, b: S) => boolean = Object.is,
  opts: UseEventValueOptions = {},
): S {
  const bus = useBus();
  const { replay = true } = opts;

  const subscribe = useCallback(
    (cb: () => void) => bus.subscribe(name, cb),
    [bus, name],
  );

  const getSnapshot = useCallback((): EventPayload<K> | undefined => {
    if (!replay && !bus.hasLast(name)) return undefined;
    return bus.getSnapshot(name) as EventPayload<K> | undefined;
  }, [bus, name, replay]);

  // SSR getServerSnapshot: same as getSnapshot. This is a client-only
  // library in practice, but providing a value keeps it harmless under
  // hydration.
  const getServerSnapshot = getSnapshot;

  return useSyncExternalStoreWithSelector(
    subscribe,
    getSnapshot,
    getServerSnapshot,
    selector as (snap: EventPayload<K> | undefined) => S,
    isEqual,
  );
}
