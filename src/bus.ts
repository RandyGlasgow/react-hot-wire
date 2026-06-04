// Framework-agnostic event bus. No React imports. Synchronous emit.
//
// Design invariants (see PLAN.md Phase 2 + HANDOFF.md "Perf invariants"):
//   - emit() is O(N subscribers for that event); single Map.get + Set walk.
//   - Each handler is invoked inside its own try/catch so a thrower cannot
//     abort siblings; errors are routed to onError (default console.error).
//   - getSnapshot(name) returns the same reference that was last emitted —
//     no cloning, no wrapping — so useSyncExternalStore's Object.is cache
//     check is preserved.
//   - subscribe() (for useSyncExternalStore) is intentionally separate from
//     on() so that store-style subscribers and handler-style subscribers
//     can be reasoned about independently.

export type Handler<T = unknown> = (payload: T) => void;
export type ErrorHandler = (err: unknown, eventName: string) => void;

export interface BusOptions {
  onError?: ErrorHandler;
}

const defaultOnError: ErrorHandler = (err, name) => {
  // eslint-disable-next-line no-console
  console.error(`[react-hot-wire] handler for "${name}" threw:`, err);
};

export class Bus {
  private readonly listeners: Map<string, Set<Handler>> = new Map();
  private readonly storeSubs: Map<string, Set<() => void>> = new Map();
  private readonly lastValues: Map<string, unknown> = new Map();
  private readonly onError: ErrorHandler;

  constructor(opts?: BusOptions) {
    this.onError = opts?.onError ?? defaultOnError;
  }

  emit(name: string, payload: unknown): void {
    // Always record the last value, even if there are no listeners — this
    // powers the "replay on mount" behaviour of useEventValue.
    this.lastValues.set(name, payload);

    const handlers = this.listeners.get(name);
    if (handlers !== undefined && handlers.size > 0) {
      // Iterate the live Set. A handler unsubscribing itself mid-iteration
      // is safe because Set iteration tolerates deletion of the current
      // element. Per-handler try/catch keeps sibling delivery alive.
      for (const handler of handlers) {
        try {
          handler(payload);
        } catch (err) {
          try {
            this.onError(err, name);
          } catch {
            // onError itself threw — swallow to keep the bus alive.
          }
        }
      }
    }

    const subs = this.storeSubs.get(name);
    if (subs !== undefined && subs.size > 0) {
      for (const cb of subs) {
        try {
          cb();
        } catch (err) {
          try {
            this.onError(err, name);
          } catch {
            // ignore
          }
        }
      }
    }
  }

  on(name: string, handler: Handler): () => void {
    let set = this.listeners.get(name);
    if (set === undefined) {
      set = new Set();
      this.listeners.set(name, set);
    }
    set.add(handler);

    let unsubscribed = false;
    return () => {
      if (unsubscribed) return;
      unsubscribed = true;
      const s = this.listeners.get(name);
      if (s === undefined) return;
      s.delete(handler);
      if (s.size === 0) this.listeners.delete(name);
    };
  }

  // useSyncExternalStore integration: notify-only subscription, separate
  // from on(). The callback receives no payload — React will pull via
  // getSnapshot.
  subscribe(name: string, cb: () => void): () => void {
    let set = this.storeSubs.get(name);
    if (set === undefined) {
      set = new Set();
      this.storeSubs.set(name, set);
    }
    set.add(cb);

    let unsubscribed = false;
    return () => {
      if (unsubscribed) return;
      unsubscribed = true;
      const s = this.storeSubs.get(name);
      if (s === undefined) return;
      s.delete(cb);
      if (s.size === 0) this.storeSubs.delete(name);
    };
  }

  // Returns the exact reference last emitted (or undefined if never emitted).
  // Object.is stability across calls is the contract that lets
  // useSyncExternalStore avoid spurious re-renders.
  getSnapshot(name: string): unknown | undefined {
    return this.lastValues.get(name);
  }

  getLast(name: string): unknown | undefined {
    return this.lastValues.get(name);
  }

  hasLast(name: string): boolean {
    return this.lastValues.has(name);
  }

  // Test helper / Provider unmount cleanup.
  clear(): void {
    this.listeners.clear();
    this.storeSubs.clear();
    this.lastValues.clear();
  }
}
