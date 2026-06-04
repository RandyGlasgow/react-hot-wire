'use client';

// Returns a stable `emit` callback bound to the current bus. Identity changes
// only when the bus instance changes (i.e. crossing a provider boundary).

import { useCallback } from 'react';
import type { EventName, EventPayload } from '../types';
import { useBus } from './useBus';

export function useEmitter() {
  const bus = useBus();
  return useCallback(
    <K extends EventName>(name: K, payload: EventPayload<K>): void => {
      bus.emit(name, payload);
    },
    [bus],
  );
}
