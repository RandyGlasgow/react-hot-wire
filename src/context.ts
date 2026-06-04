// Module-level rootBus + BusContext.
//
// rootBus is the default context value so hooks (Phase 4) work without a
// Provider — useful for tests, scripts, and incremental adoption. When
// HotWireProvider is mounted it overrides the context with its own Bus
// instance, which is memoised for the Provider's lifetime.
//
// NOTE: this file is intentionally directive-free. The Provider component
// (HotWireProvider.tsx) carries the `'use client'` directive; this module
// is plain ESM and is safe to import from server components.

import { createContext } from 'react';
import { Bus } from './bus';

export const rootBus = new Bus();

export const BusContext = createContext<Bus>(rootBus);
