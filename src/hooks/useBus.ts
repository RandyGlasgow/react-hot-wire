'use client';

// Returns the Bus from context. Defaults to rootBus when no provider is
// mounted (see src/context.ts), so this hook is always safe to call.

import { useContext } from 'react';
import type { Bus } from '../bus';
import { BusContext } from '../context';

export function useBus(): Bus {
  return useContext(BusContext);
}
