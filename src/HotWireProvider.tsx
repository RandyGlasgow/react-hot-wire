'use client';

// HotWireProvider — wraps a subtree in a fresh Bus instance.
//
// Invariants:
//   - The context value is the Bus instance itself; it must be stable across
//     re-renders (useMemo) so consumers of useSyncExternalStore don't see a
//     new store on every render.
//   - Payload state never lives in the context value. Reactive reads happen
//     via the hooks layer (useEventValue) against the Bus's internal store.
//   - On unmount we call bus.clear() to drop listeners and last-value cache
//     so a stale closure can't keep emitting into a detached tree.

import { useEffect, useMemo, type ReactNode } from 'react';
import { Bus, type ErrorHandler } from './bus';
import { BusContext } from './context';

export interface HotWireProviderProps {
  children: ReactNode;
  onError?: ErrorHandler;
}

export function HotWireProvider({ children, onError }: HotWireProviderProps) {
  const bus = useMemo(() => new Bus({ onError }), [onError]);

  useEffect(() => {
    return () => {
      bus.clear();
    };
  }, [bus]);

  return <BusContext.Provider value={bus}>{children}</BusContext.Provider>;
}
