'use client';

// Returns a stable `emit` callback bound to the current bus. Identity changes
// only when the bus instance changes (i.e. crossing a provider boundary).
//
// TODO(phase5): swap the minimal generic for the typed `EventName` /
// `EventPayload<K>` map declared in src/types.ts.

import { useCallback } from 'react';
import { useBus } from './useBus';

export function useEmitter() {
  const bus = useBus();
  return useCallback(
    <K extends string, P = unknown>(name: K, payload: P): void => {
      bus.emit(name, payload);
    },
    [bus],
  );
}
